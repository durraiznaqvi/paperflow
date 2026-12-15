# PAPERFLOW: Submission

*Your team's workspace for better thinking.* A collaborative document workspace in the style of Google Docs.

## Links

- Live app: https://paperflow-4jm6.onrender.com/
- Code: https://github.com/durraiznaqvi/paperflow
- Walkthrough video: https://youtu.be/FR5Xvf3j0Iw (also in `WALKTHROUGH_URL.txt`)

## Demo accounts

No passwords. Pick an account on the sign-in screen (mocked authentication, for review only):

| Name | Email |
|---|---|
| Durraiz Naqvi | durraiz@example.com |
| Sara Khan | sara@example.com |
| Omar Farooq | omar@example.com |

To test sharing: sign in as Durraiz, create a document, share it with Sara, then switch accounts from the avatar menu.

## What is included

- `src/` API and SQLite layer; `client/` front-end source; `public/` built assets; `test/` automated tests
- `README.md` local setup and run instructions
- `ARCHITECTURE.md` architecture note
- `AI_WORKFLOW.md` AI workflow note
- `WALKTHROUGH_URL.txt` video link
- `docs/screenshots/` screenshots of the main screens
- `Dockerfile`, `render.yaml` deployment configuration

## What works

- Create, rename, edit and reopen documents; data stored in SQLite and kept across refresh and restart
- Rich text (TipTap): bold, italic, underline, Heading 1/2, bullet and numbered lists, alignment, undo/redo; autosave with saved / saving / failed states
- Import of `.txt`, `.md` and `.docx` (2 MB limit), each becoming a new editable document
- Sharing as owner, editor or viewer, enforced by the server on every request
- My documents, Shared with me, Recent, Starred, Trash (restore, permanent delete), search
- Conflict detection when two people save the same document

## What is incomplete

- Sign-in is mocked, not real authentication
- No real-time co-editing: the editor polls and shows a conflict prompt
- No version history, comments or link sharing
- `.docx` import drops images and tables
- Tested in Chrome only; no accessibility audit

## What I would build next with 2 to 4 more hours

1. Real authentication (email sign-in or OAuth) in place of the demo accounts
2. Live collaboration with websockets and a CRDT, plus presence indicators
3. Version history with restore
4. Component-level tests for the editor, and a move to Postgres for multiple instances

## How it was checked

- 9 automated API tests (`npm test`): authentication, sharing roles, unauthorized access, upload validation, persistence across restart, trash, conflicts
- A Playwright browser walkthrough (`npm run test:e2e`) that runs the whole flow in Chrome
- Manual check on the deployed app: sign-in, formatting and refresh, sharing, viewer restrictions, and persistence after a restart
