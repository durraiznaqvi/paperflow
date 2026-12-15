# Architecture

## Overview

One Node process serves a JSON API and the static client. State lives in a single SQLite file.

```
Browser (ES modules, TipTap)  --JSON/fetch-->  Express API  -->  SQLite (node:sqlite)
        hash routing, autosave                  access checks      users, documents, shares, stars, sessions
```

## Backend (`src/`)

- `app.js`: `createApp({dbPath})` builds the Express app and wires all routes (a factory, so tests run an isolated instance on an in-memory or temp database).
- `db.js`: schema creation, lightweight migrations (`ALTER TABLE` when a column is missing), seeded users, optional sample document.
- `content.js`: HTML sanitizer (allow-list), `.txt`/`.md`/`.docx` conversion, text extraction for excerpts and search.
- `server.js`: entry point (`PORT`, `DB_PATH`).

### Database

| Table | Purpose |
|---|---|
| `users` | id, name, email (unique) |
| `sessions` | random token to user, for the mocked sign-in cookie |
| `documents` | title, sanitized HTML `content`, `owner_id`, `source` (document/txt/md/docx), `trashed_at`, `updated_by`, created/updated timestamps (updated with millisecond precision) |
| `shares` | (document, user) primary key, role `viewer` or `editor`; cascades on delete |
| `stars` | (user, document) primary key; stars are per user |

### Authentication

Mocked: `POST /api/login` with a seeded email sets an `HttpOnly`, `SameSite=Lax` session cookie (`Secure` in production). There are no passwords. This is a demo mechanism and the UI says so.

### Authorization

Every document route goes through one `access(id, user)` helper that returns the caller's role (`owner`, `editor`, `viewer`) or throws **404**, so a document you cannot see is indistinguishable from one that does not exist. Then per route:

- read: any role; write (`PUT`): owner or editor, otherwise **403**; trashed documents are read-only (**409**) and visible only to their owner;
- share, unshare, trash, restore, permanent delete: owner only (**403**);
- star: any role (stars are private to the user).

### Content safety

Editor HTML is sanitized on every write path (save, import). Only the tags the editor produces are allowed (paragraphs, h1 to h3, bold, italic, underline, lists, blockquote), and the only attribute is an inline `text-align` style. Imported text is escaped. Scripts, event handlers and other styles are stripped.

### Concurrency

Last-write-wins would lose edits, so `PUT` accepts `base` (the `updated_at` the client last saw). A mismatch returns **409** with the current document and the client offers "Load latest" or "Keep mine". The editor also polls every 8 seconds when it has no unsaved changes, so collaborators' edits and role changes appear without a refresh. It is not real-time co-editing.

## Frontend (`client/`, bundled to `public/assets/`)

- `main.js`: boot, hash router (`#/`, `#/mine`, `#/shared`, `#/recent`, `#/starred`, `#/trash`, `#/doc/:id`), account switching, drag-and-drop import, shortcuts.
- `views/`: `login`, `sidebar`, `workspace` (lists, rows, menus), `editor` (TipTap, autosave, conflicts), `share` (dialog).
- `api.js`: one place for fetch and error handling. `ui.js`: DOM helper (strings are always text nodes, never HTML), toasts, confirm and prompt dialogs, popover menu. `state.js`, `icons.js` (the Lucide icons in use), `styles.css` (tokens at the top).

Design: warm off-white background, white document sheet, forest-green accent, Inter for the interface and Newsreader for document text, thin neutral borders, no gradients or decorative cards.

## Key decisions

- **TipTap instead of a hand-built editor.** The first version used `contenteditable` and `execCommand`, which is deprecated and inconsistent across browsers.
- **Soft delete.** Deleting is reversible; permanent deletion needs two steps.
- **404 for hidden documents** so ids cannot be probed.
- **Vanilla JS, no framework.** The UI is small; this keeps the bundle and the dependency list short. A larger product would likely adopt a framework and TypeScript.
- **SQLite via `node:sqlite`.** Zero setup for reviewers. Still marked experimental in Node 22.

## Limitations

- Mocked sign-in; the user list endpoint is public to any signed-in user.
- No real-time collaboration (polling plus conflict detection, not CRDTs).
- SQLite on a single instance: no horizontal scaling, and it needs a persistent volume.
- Document content is HTML, not a structured schema; no version history.
- `.docx` import drops images and tables.
- No rate limiting, CSRF tokens (relies on `SameSite=Lax`), or audit log.
- Only tested in Chrome.
