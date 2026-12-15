# AI workflow

## Tools

Claude (Anthropic) for planning, implementation, tests and documentation. It worked in a sandbox with a shell, Node and a real Chrome browser driven by Playwright.

## My role

- I wrote the product brief (PAPERFLOW) and chose the design references: Linear-style list rows, Craft-style sidebar, Notion-style share dialog.
- I asked the hosting questions (Docker, Vercel, Render) and chose Render. Vercel was ruled out because SQLite needs a persistent disk.
- I created the GitHub repository, pushed the code, and deployed it on Render.
- I tested the live site myself, including a restart, before submitting.
- I uploaded the walkthrough video to YouTube and assembled the submission.

## What the AI did

- Scaffolded the API, schema and migrations; wrote the sanitizer and the Markdown/DOCX import.
- Built the UI from the brief and the reference screenshots.
- Wrote the API tests and the browser walkthrough, reviewed screenshots for visual defects, and recorded the captioned walkthrough video.
- Drafted the README, ARCHITECTURE and this note.

## Decisions

- TipTap instead of a custom editor. The first version used `execCommand` and was replaced once the brief asked for a mature editor library.
- 404 (not 403) for documents the caller cannot see.
- Soft delete with a trash.
- Optimistic concurrency (`base` version) instead of silent last-write-wins.
- Mocked accounts instead of real passwords or OAuth, clearly labelled as mocked.
- Polling plus conflict detection instead of live co-editing (CRDT/websockets), because of the time limit.
- No front-end framework, to keep the bundle and dependencies small.

## Verification

- 9 API tests: authentication, create/edit/sanitization, persistence across an app restart, sharing roles, strangers and unauthorized access, upload validation, stars/search/trash/restore, concurrent-edit conflicts.
- A Playwright script runs the acceptance flow in Chrome: sign in, create, rename, format, autosave, refresh, import `.md` and `.docx`, reject `.exe`, search, share, switch user, edit as editor, confirm viewer is read-only (UI and a direct 403), confirm a stranger gets "Document not found" by URL, trash and restore, a 390px layout check, server restart, and no unexpected console errors. It was run several times; one early failure was a test timing bug and one was a real UX gap (no account switcher on the not-found page), which was fixed.
- Screenshots were reviewed by eye; this caught a literal "null" rendered in a banner and in the trash note, and duplicated words in a document excerpt, all fixed.
- The live site on Render was checked by the assistant (`/healthz` and the seeded user list) and by me through the full flow.

## What was not verified

The Docker image was not built in the AI sandbox (no Docker there); Render builds it on deploy. Firefox, Safari and screen-reader behaviour were not tested.
