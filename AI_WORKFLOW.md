# AI workflow

> Draft written by the AI assistant that built this project. Edit it to reflect your own involvement before submitting: what you directed, reviewed and changed.

## Tools

Claude (Anthropic) for planning, implementation, tests and documentation, working in a sandbox with a shell, Node and a real Chrome browser driven by Playwright.

## Where AI helped

- Scaffolding the API, schema and migrations; writing the sanitizer and the Markdown/DOCX import.
- Building the UI from the design brief and reference screenshots (Linear-style list rows, Craft-style sidebar, Notion-style share dialog).
- Writing the API tests and the browser walkthrough, and reviewing screenshots for visual defects.

## Suggestions accepted

- TipTap in place of a custom editor.
- 404 (not 403) for documents the caller cannot see.
- Soft delete with a trash.
- Optimistic concurrency (`base` version) instead of silent last-write-wins.

## Suggestions changed or rejected

- The first version's `execCommand` editor was replaced once the brief asked for a mature editor library.
- A real password or OAuth login was rejected as out of scope; mocked accounts are labelled as such.
- Live co-editing (CRDT/websockets) was rejected for the timebox; polling plus conflict detection was used.
- A framework (React) was rejected to keep the bundle and dependencies small.

## Verification

- 9 API tests: authentication, create/edit/sanitization, persistence across an app restart, sharing roles, strangers and unauthorized access, upload validation, stars/search/trash/restore, concurrent-edit conflicts.
- A Playwright script runs the acceptance flow in Chrome: sign in, create, rename, format, autosave, refresh, import `.md` and `.docx`, reject `.exe`, search, share, switch user, edit as editor, confirm viewer is read-only (UI and a direct 403), confirm a stranger gets "Document not found" by URL, trash and restore, a 390px layout check, server restart, and no unexpected console errors. It was run several times; one early failure was a test timing bug and one was a real UX gap (no account switcher on the not-found page), which was fixed.
- Screenshots were reviewed by eye; this caught a literal "null" rendered in a banner and in the trash note, and duplicated words in a document excerpt, all fixed.

## What was not verified

Deployment, Firefox/Safari, and screen-reader behaviour.
