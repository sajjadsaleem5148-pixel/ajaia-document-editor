# Video outline (3–5 minutes)

Record on the live production URL, in a private window. Rough timings in brackets.

## 1. Intro (0:00–0:20)
- "Ajaia Docs: a lightweight Google Docs-style editor. Next.js 16 with Route Handlers, Firebase Auth and Firestore, Tiptap, deployed on Vercel."
- One sentence on priorities: access control and never losing or silently overwriting work came first.

## 2. Main flow as Alice (0:20–1:50)
- Login page: point out the one-click demo buttons and that there is no public sign-up. Click **Alice**.
- Dashboard: My documents and Shared with me, owner and last-updated time.
- **New document** → type a title → H1, a paragraph with **bold**, *italic*, underline (show Ctrl+B / Ctrl+I), a bulleted list, a numbered list. Show the toolbar's active states and undo/redo.
- Watch the status go *Unsaved changes → Saving… → Saved*. Press **Ctrl+S** once.
- **Refresh**: everything is still there.
- **Share** → try an unknown email (clear error), your own email (clear error), then `bob@ajaia.test`.
- **Import file**: a `.md` (headings and lists survive) and a `.docx`. Mention `.txt` is plain text, 1 MB limit, and images or complex Word formatting are not preserved.
- **Export .md** (stretch goal): open the downloaded file.

## 3. Collaboration as Bob (1:50–2:50)
- Second window, sign in as **Bob**. The document is under **Shared with me** with Alice as owner.
- Open it: there is no Share button and no delete option, because Bob is an editor, not the owner. Edit and save.
- **Conflict demo**: with both windows open, Alice types and saves; Bob types → **Edited elsewhere → Reload**, which first warns about unsaved text and offers to copy it. Explain: optimistic concurrency, PATCH carries the version, 409 inside a Firestore transaction, nobody silently overwrites anyone.
- Back in Alice's window, refresh: Bob's edit is there.

## 4. Under the hood (2:50–3:50)
- Show ARCHITECTURE.md's diagram: browser uses Firebase only to sign in; every request goes to `/api/*` with a bearer token verified by the Admin SDK; handler → service → pure permission functions → Firestore repository.
- `firestore.rules` denies all client access, so the API is the only door. Strangers get 404, editors get 403 on owner-only actions.
- "MERN" mapping: Route Handlers instead of Express, Firestore instead of MongoDB, so there's no separate server to run.
- Tests: `npm test` (permission matrix, every API route, import, autosave, export) with no Firebase credentials; Playwright end-to-end against the Firebase emulators; CI on GitHub Actions.

## 5. What was deprioritized (3:50–4:20)
- Real-time co-editing, comments, version history, viewer roles, public links, images and attachments. Conflicts are rejected and reloaded rather than merged.
- What's next with 2–4 more hours: see SUBMISSION.md (for example presence indicators and a merge-assist on conflict).

## 6. AI use (4:20–4:50)
- Claude Code wrote most of the code; every phase was verified with lint, type check, tests and build.
- Examples of AI mistakes caught by verification: lost Word underline on import (caught by a test), a stale-version cache bug, the Firebase Admin init during build. See AI_WORKFLOW.md.
