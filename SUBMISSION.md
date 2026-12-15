# Submission

## What is included

- `src/` Express API and SQLite layer; `client/` front-end source; `public/` built assets
- `test/` API tests and the browser walkthrough; `docs/screenshots/` screenshots from the walkthrough
- `README.md`, `ARCHITECTURE.md`, `AI_WORKFLOW.md`, `WALKTHROUGH_URL.txt`
- `Dockerfile`, `render.yaml`

## Completion status

| Requirement | Status |
|---|---|
| Create, rename, edit, reopen documents | Done |
| Rich text (bold, italic, underline, H1/H2, lists, alignment, undo/redo) | Done |
| Persistence in SQLite, survives refresh and restart | Done, tested |
| File import `.txt`, `.md`, `.docx` | Done, tested |
| Sharing (owner, editor, viewer), server-enforced | Done, tested |
| Demo accounts and switcher | Done (mocked, no passwords) |
| Search, stars, trash, word count, shortcuts, skeletons, toasts | Done |
| Automated tests | 9 API tests plus a browser walkthrough |
| Deployment | Configured, **not deployed or verified** |
| Walkthrough video | **Not recorded** |

## Known limitations

See `ARCHITECTURE.md`. Notably: mocked sign-in, no real-time co-editing (polling and conflict detection), SQLite needs a persistent volume, tested in Chrome only.

## Live URL

Not available. Fill in only after deploying and verifying: **TODO**

## Walkthrough video

Not available. Put the link in `WALKTHROUGH_URL.txt` once recorded.

## Demo credentials

No passwords. Pick an account on the sign-in screen: `durraiz@example.com`, `sara@example.com`, `omar@example.com`.
