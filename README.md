# Ajaia Docs

A lightweight, Google Docs-inspired document editor. Sign in, create and format documents, autosave, import files, export to Markdown, and share with teammates who can then edit.

- **Live app:** see [SUBMISSION.md](SUBMISSION.md)
- **Design notes:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **AI usage:** [AI_WORKFLOW.md](AI_WORKFLOW.md)

## Test accounts

| User | Email | Password |
|---|---|---|
| Alice (owns the sample document) | `alice@ajaia.test` | value of `NEXT_PUBLIC_DEMO_PASSWORD` |
| Bob (sample document is shared with him) | `bob@ajaia.test` | value of `NEXT_PUBLIC_DEMO_PASSWORD` |

The login page has one-click **Alice** and **Bob** buttons. These are throwaway demo accounts; the demo password is the only credential exposed to the browser. There is no public sign-up.

## Features

- Email/password sign-in (Firebase Auth), one-click demo accounts
- Dashboard: **My documents** and **Shared with me**, owner and last-updated time, New document, Import file, delete with confirmation
- Editor: editable title; bold, italic, underline, H1–H3, normal text, bulleted and numbered lists, undo/redo, with active states and keyboard shortcuts
- Autosave about 1 s after typing stops, plus **Ctrl/Cmd+S**; status shows Unsaved changes, Saving…, Saved, Save failed (Retry) or Edited elsewhere (Reload)
- Conflict protection: a stale save returns 409 instead of overwriting someone else's work
- Warning before leaving with unsaved changes
- Sharing by email with existing accounts (owner only); remove access
- Import `.txt`, `.md`, `.docx` into a new document
- Export to Markdown (`.md`)

### Supported import files

| Type | How it is imported |
|---|---|
| `.txt` | Plain text. Each line becomes a paragraph; nothing is treated as formatting. |
| `.md` | Headings, bold, italic, links, bulleted and numbered lists, quotes, code. |
| `.docx` | Headings, bold, italic, underline, lists, links. |

**Limits:** `.txt`, `.md` and `.docx` only, **1 MB maximum**, each import creates a new document. **Images and complex Word formatting (tables, colors, fonts, page layout) are not preserved.** Scripts and unknown markup are always removed. Empty or corrupt files are rejected with a message.

## Requirements

- Node.js 24 LTS (`.nvmrc`) and npm
- A Firebase project on the free Spark plan. Only Authentication and Firestore are used; there is no Cloud Storage and no Analytics.

## Firebase setup (one time)

### 1. Enable Email/Password sign-in

1. Open <https://console.firebase.google.com> and select **ajaia-document-editor**.
2. Left menu: **Build → Authentication**. Click **Get started** if shown.
3. Open the **Sign-in method** tab and click **Email/Password**.
4. Turn on **Email/Password** (leave *Email link* off) and click **Save**.
5. In **Authentication → Settings → User actions**, untick **Enable create (sign-up)**, so accounts can only be created by the seed script or an admin.

### 2. Create Firestore in production mode

1. Left menu: **Build → Firestore Database → Create database**.
2. Choose **Standard edition** if asked, keep the database ID `(default)`, pick a location (for example `nam5` or `eur3`; this cannot be changed later), click **Next**.
3. Choose **Start in production mode** and click **Create**.

### 3. Publish the security rules

`firestore.rules` denies **all** direct reads and writes from browsers. The app reaches Firestore only from the server, through the Admin SDK, which is not subject to these rules. So every access goes through the API's permission checks.

- **Console:** Firestore Database → **Rules** tab → replace the contents with [`firestore.rules`](firestore.rules) → **Publish**.
- **CLI (alternative):** `npx firebase-tools login`, then `npx firebase-tools deploy --only firestore:rules --project ajaia-document-editor`.

### 4. Generate the service account key

1. Gear icon next to **Project Overview → Project settings**.
2. **Service accounts** tab, keep **Firebase Admin SDK** selected, click **Generate new private key → Generate key**. A JSON file downloads.
3. Copy three values from that JSON into `.env.local` (never into chat, a commit or a screenshot):
   - `project_id` → `FIREBASE_PROJECT_ID`
   - `client_email` → `FIREBASE_CLIENT_EMAIL`
   - `private_key` → `FIREBASE_PRIVATE_KEY`, on one line, in double quotes, keeping the `\n` sequences exactly as in the JSON. The app converts `\n` back to newlines.
4. Store the JSON file outside the project folder, or delete it.

## Environment variables

Copy [`.env.example`](.env.example) to `.env.local` and fill in the blanks.

| Variable | Where it is used | Secret? |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Browser sign-in | No (public web config) |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Browser sign-in | No |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Browser sign-in | No |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Browser sign-in | No |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Browser sign-in | No |
| `NEXT_PUBLIC_DEMO_PASSWORD` | Seed script and demo buttons | Throwaway; visible in the browser by design |
| `FIREBASE_PROJECT_ID` | Server (Admin SDK) and seed | No |
| `FIREBASE_CLIENT_EMAIL` | Server (Admin SDK) and seed | **Yes** |
| `FIREBASE_PRIVATE_KEY` | Server (Admin SDK) and seed | **Yes** |

## Run locally

```bash
cp .env.example .env.local   # then fill in the blanks
npm install
npm run seed                 # creates Alice, Bob, their profiles and a shared sample document
npm run dev                  # http://localhost:3000
```

`npm run seed` is idempotent: run it as often as you like. It creates or updates the two users (resetting their password to `NEXT_PUBLIC_DEMO_PASSWORD`), writes their profiles, and creates the sample document `welcome-sample` (owned by Alice, shared with Bob) if it does not exist.

## Test

| Command | What it does | Needs |
|---|---|---|
| `npm run lint` | ESLint | nothing |
| `npm run typecheck` | Next route types + `tsc --noEmit` | nothing |
| `npm test` | Vitest: permissions, all API routes, import, autosave, export | **no Firebase credentials** |
| `npm run build` | Production build | **no Firebase credentials** |
| `npm run test:e2e` | Playwright in Chromium against the Firebase emulators | Java 25+ on `PATH` (required by current firebase-tools); `npx playwright install chromium` once |

The end-to-end suite starts the Firebase Auth and Firestore emulators (project `demo-ajaia`, which cannot touch real resources) and the dev server on port 3100, wipes the emulators, runs the real seed script twice (to prove idempotency), and adds a third user, Carol, who has no access to anything.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, type check, unit tests and build on every push and pull request.

## Deploy (Vercel)

1. In the Vercel project **ajaia-document-editor → Settings → Environment Variables**, add every variable from the table above for **Production** (and **Preview** if you use preview deployments). Paste `FIREBASE_PRIVATE_KEY` exactly as in `.env.local`, including the quotes' content but not the quotes themselves.
2. Deploy: push to the connected Git repository, or run `npx vercel login` once, then `npx vercel link` (choose the existing project) and `npx vercel --prod`.
3. In Firebase: **Authentication → Settings → Authorized domains → Add domain**, and add the production domain (for example `ajaia-document-editor.vercel.app`). Without this, sign-in on the live site fails.
4. In Vercel: **Settings → Deployment Protection**, make sure **Vercel Authentication** is off for Production, so reviewers are not asked to log in to Vercel. Check by opening the production URL in a private window.
5. Run `npm run seed` locally once against the real project (it uses `.env.local`).
6. Open `/api/health` on the production URL. `{"ok":true,...}` means the server can reach Firebase. A 503 lists which server variables are missing (names only, never values) and the error message.

### Production smoke test

In a private window, on the stable production URL:

1. Sign in as **Alice**: the sample document appears under My documents.
2. **New document**: type a title, format text (bold, heading, list), wait for **Saved**, refresh, and check the formatting is still there.
3. **Share** it with `bob@ajaia.test`.
4. **Import** a `.txt`, a `.md` and a `.docx`.
5. Sign out, sign in as **Bob**: the document is under **Shared with me**. Open it, edit, wait for **Saved**.
6. Sign back in as Alice and confirm Bob's edit is there.

## Project layout

```text
src/app/                 pages (login, dashboard, editor) and API route handlers
src/app/api/             /api/documents, /api/documents/[id], /shares, /import, /me
src/server/              server-only: auth wrapper, errors, schemas, permissions,
                         service, repositories, import conversion, Firebase Admin
src/lib/                 client API (Axios + TanStack Query), auth context,
                         editor schema, autosave, Markdown export, import rules
src/components/          app header, auth guard, editor toolbar, share dialog, shadcn/ui
scripts/seed.ts          idempotent demo seed
tests/                   Vitest (no Firebase needed)
e2e/                     Playwright end-to-end tests (Firebase emulators)
firestore.rules          deny-all client rules
```
