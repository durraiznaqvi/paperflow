# PAPERFLOW

*Your team's workspace for better thinking.*

PAPERFLOW is a collaborative document workspace: create, edit, import, star, search and share rich-text documents. It was built for the Ajaia AI-Native Full Stack Developer assignment.

## Features

- **Workspace:** Home, My documents, Shared with me, Recent, Starred and Trash, with search (title and text), loading skeletons, intentional empty states and toasts.
- **Editor:** TipTap (ProseMirror) with bold, italic, underline, Heading 1/2, paragraph, bullet and numbered lists, text alignment, undo/redo, word count, and debounced autosave with saving / saved / failed states and a Retry action.
- **Import:** `.txt`, `.md` and `.docx` (2 MB max) by button or drag-and-drop. Each file becomes a new editable document.
- **Sharing:** owner, editor and viewer roles, a user picker, role changes, removal. Permissions are stored in SQLite and checked by the server on every document operation.
- **Safe deletion:** documents go to the trash (hidden from collaborators), can be restored, and are deleted permanently only from the trash after a confirmation.
- **Conflict protection:** saves carry the version they were based on. If a collaborator saved in the meantime, the editor pauses and offers "Load latest" or "Keep mine" instead of silently overwriting.
- **Responsive** down to phone widths.

## Tech stack

Node 22 (built-in `node:sqlite`), Express 5, multer, mammoth (.docx), sanitize-html. Front end: vanilla ES modules, TipTap, Lucide icons, Inter and Newsreader fonts (self-hosted), bundled with esbuild. Tests: `node:test` and Playwright.

## Run it

```bash
npm install
npm run build      # bundles client/ into public/assets
npm start          # http://localhost:3000
```

`npm run dev` rebuilds with source maps and starts the server. The database file is created on first start at `data/app.db`; tables are created and migrated automatically. On first start with an empty database, one sample "Welcome to PAPERFLOW" document is added for Durraiz (set `SEED_SAMPLE=0` to skip).

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DB_PATH` | `data/app.db` | SQLite file; point it at a persistent disk in production |
| `NODE_ENV` | | `production` marks the session cookie `Secure` (needs HTTPS) |
| `SEED_SAMPLE` | | `0` skips the sample document |

No secrets are required.

## Demo accounts

Authentication is **mocked on purpose**: you pick a seeded user and there are no passwords. It exists so reviewers can test ownership and sharing, and it is not production authentication. Switch accounts from the avatar menu (sidebar, or the top bar in the editor).

| Name | Email |
|---|---|
| Durraiz Naqvi | durraiz@example.com |
| Sara Khan | sara@example.com |
| Omar Farooq | omar@example.com |

## Tests

```bash
npm test               # 9 API tests (node:test)
npm run test:e2e       # browser walkthrough of the full acceptance flow (needs Chrome and Playwright for Python)
```

The end-to-end script starts the app on a temporary database, drives it as two users, restarts the server, and checks persistence. Set `CHROME_PATH` if Chrome is not at `/usr/bin/google-chrome`. It also regenerates `docs/screenshots/`.

There is no TypeScript or linter configured, so there is no type-check or lint step.

## Upload formats

`.txt` (paragraphs), `.md` (headings, bold, italic, bullet and numbered lists, paragraphs), `.docx` (via mammoth: headings, bold/italic, lists, paragraphs; images and tables are dropped). Other types are rejected with a clear message, as are files over 2 MB.

## Deployment

SQLite needs a disk that survives restarts, so deploy to a host that offers persistent volumes. `Dockerfile` builds the client and runs the server; `render.yaml` is a Render blueprint with a 1 GB disk at `/data` (a paid instance; the free plan's disk is ephemeral and would reset data). The same image works on Fly.io or Railway with a volume mounted at `/data`.

Deployment has **not** been performed or verified from the build environment: no Docker daemon or hosting credentials were available. What was verified is the production file layout (only `src/`, `public/index.html` and `public/assets/`, with production dependencies) serving the app, the health check, the static assets and a `Secure` session cookie. After deploying, check `/healthz`, sign in as each demo user, share a document, and restart the service to confirm the document survives.
