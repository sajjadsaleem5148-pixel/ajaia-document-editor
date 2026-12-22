# Submission: Ajaia collaborative document editor

## Live app and credentials

- **Production URL:** https://ajaia-document-editor-rho.vercel.app
- **Test accounts** (one-click buttons on the login page):
  - `alice@ajaia.test`: owns the sample document "Welcome to Ajaia Docs"
  - `bob@ajaia.test`: the sample document is shared with him
  - Password for both: `demo-VQ5yQgdWWh4YRH` (throwaway; the demo buttons fill it in)
- **Video:** see [VIDEO_URL.txt](VIDEO_URL.txt)

## What is included

| Item | Where |
|---|---|
| Source code | `src/`, `scripts/`, `tests/`, `e2e/` |
| Setup, env variables, seed, run, test, deploy, accounts, supported files | [README.md](README.md) |
| Priorities, data model, access model, tradeoffs, scope cuts, MERN mapping | [ARCHITECTURE.md](ARCHITECTURE.md) |
| AI tools, speed-ups, what was changed or rejected, verification | [AI_WORKFLOW.md](AI_WORKFLOW.md), [AI_NOTES_LOG.md](AI_NOTES_LOG.md) |
| Video outline | [VIDEO_OUTLINE.md](VIDEO_OUTLINE.md) |
| Video link | [VIDEO_URL.txt](VIDEO_URL.txt) |
| Firestore rules (deny all client access) | [firestore.rules](firestore.rules) |
| Env template | [.env.example](.env.example) |
| CI (lint, type check, test, build) | [.github/workflows/ci.yml](.github/workflows/ci.yml) |

## What works

- Sign-in with email/password, one-click demo accounts, no public sign-up; signed-out users are redirected to login.
- Dashboard with **My documents** and **Shared with me**, owner and last-updated time, New document, Import file, delete with confirmation (owner only).
- Editor: editable title; bold, italic, underline, H1–H3, normal text, bulleted and numbered lists, undo/redo, with active states and keyboard shortcuts.
- Autosave about 1 s after typing stops, Ctrl/Cmd+S, at most one save in flight, edits during a save are queued; Saving / Saved / Save failed + Retry / Edited elsewhere + Reload (with an unsaved-text warning and a copy option); warning before leaving with unsaved changes.
- Optimistic concurrency: `PATCH` carries the version, checked in a Firestore transaction; stale saves get 409.
- Sharing by email to existing accounts, with clear errors for unknown email, yourself and duplicates; remove access.
- Permissions enforced on the server for every request: owner and editor can read, edit, rename and export; only the owner can share, revoke and delete (editor → 403, stranger → 404).
- Import `.txt` (plain text), `.md` and `.docx` (formatting converted through the editor schema; scripts and unknown markup dropped), 1 MB limit, checked on client and server, clear errors for unsupported, oversized, empty or corrupt files.
- **Stretch:** export to Markdown.
- Responsive layout, labelled controls, visible focus states, loading, empty and error states.

## Verification

| Check | Result |
|---|---|
| `npm run lint` | clean |
| `npm run typecheck` | clean |
| `npm test` (Vitest, no Firebase credentials) | 80 / 80 passed (7 files) |
| `npm run build` (no Firebase credentials) | succeeds |
| `npm run test:e2e` (Playwright + Firebase emulators, 14 tests) | **not completed locally**: the dev machine kept deleting files from `node_modules` (see AI_NOTES_LOG.md). One partial run booted the emulators, seed and app, and exercised the login page. The suite also runs as the `e2e` job in GitHub Actions. |
| Live deployment | Deployed to Vercel. Pages load publicly (no Vercel login); API without a token gives 401; `/api/health` gives 503 `NOT_CONFIGURED` because the service-account key is not set yet. |
| Real Firebase project, live smoke test | **not verified by the AI**: needs the service-account key (which the AI must not handle), published rules and the seed. Run the README's production smoke test after those steps. |

## What is incomplete

- **Finish the deployment** (only you can do these, they need secrets or console access): add `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` in Vercel and redeploy; publish `firestore.rules`; run `npm run seed`; add `ajaia-document-editor-rho.vercel.app` to Firebase authorized domains. Then run the production smoke test.
- **Video**: to be recorded (outline in VIDEO_OUTLINE.md).
- **Full end-to-end run**: the Playwright suite is written but has not completed a run yet (see Verification).
- The "leave page" warning covers tab close/reload (`beforeunload`) and the in-app back link, but not the browser's Back button inside the single-page app.
- `.docx` import keeps headings, bold, italic, underline, lists and links; tables, images, colors and fonts are dropped by design.

## With another 2–4 hours

1. **Presence and soft locking**: show "Bob is editing" using a lightweight heartbeat, to make conflicts rarer before they happen.
2. **Merge assist on conflict**: show the other person's version next to yours and let the user pick or copy, instead of only reload.
3. **Viewer role** (read-only sharing): the permission functions are already pure, so this is a new role plus UI.
4. **Server-side sessions** (HTTP-only cookie) so pages can render on the server and the auth redirect happens before any client code runs.
5. **Version history**: store a snapshot every N saves in a subcollection and offer restore.
6. Cache the Firebase emulator jar in CI to speed up the `e2e` job.
