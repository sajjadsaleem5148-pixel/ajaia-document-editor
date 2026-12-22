# Architecture

## Priorities

In order: **access control**, **no lost or silently overwritten work**, **working end-to-end flow**, **clear code**, then features. Every scope cut below was made to protect the first three.

## Overview

```
Browser (Next.js client components)
  ├─ Firebase Auth client SDK ── sign-in only, yields an ID token
  └─ Axios ── /api/*  with  Authorization: Bearer <ID token>
                │
Next.js Route Handlers (src/app/api/**)          HTTP: parse, validate (Zod), status codes
  └─ authed() wrapper (src/server/http.ts)        verifies the ID token (RS256, Google keys) on every request
       └─ Service (src/server/documents/service.ts)   business rules; calls pure permission checks
            ├─ Permissions (src/server/permissions.ts) pure functions, no I/O
            └─ Repository (src/server/documents/*-repository.ts)
                 └─ Cloud Firestore via firebase-admin (transactions for writes that depend on reads)
```

### "MERN" mapping

The brief mentioned MERN. This app keeps the same shape with a smaller deployment footprint:

| MERN | Here | Why |
|---|---|---|
| MongoDB | Cloud Firestore | Managed, free tier, no server to run; transactions give us optimistic concurrency. |
| Express | Next.js Route Handlers | Same request/response model, deployed with the frontend as Vercel functions. No separate server. |
| React | React 19 (Next.js App Router) | Same. |
| Node | Node 24 | Same. |

There is deliberately no Express server and no MongoDB.

### Layers

- **Route handlers** (`src/app/api/**/route.ts`) are a few lines each: validate input with Zod, call one service function, return JSON.
- **`authed()`** (`src/server/http.ts`) reads the bearer token *before* touching any dependency, verifies it (`src/server/verify-token.ts`: signature against Google's published `securetoken` keys with `jose`, plus issuer, audience, expiry, subject and `auth_time` checks, the same checks Firebase documents for third-party verification), and maps errors to `{ error: { code, message } }` with the right status.
- **Service** (`src/server/documents/service.ts`) holds the rules: who may do what, version checks, share edge cases, content validation against the editor schema.
- **Permissions** (`src/server/permissions.ts`) are pure functions (`roleFor`, `can`, `assertCan`), unit-tested exhaustively.
- **Repositories** (`src/server/documents/types.ts` interfaces) have a Firestore implementation and an in-memory one. Tests and the API test suite run against the in-memory one, so **no Firebase credentials are needed for `npm test` or `npm run build`**.
- **Dependency injection** is a tiny container (`src/server/context.ts`): production lazily creates Firebase-backed deps; tests call `setDepsForTesting()`.

## Data model

```
users/{uid}
  email        string, lowercase (sharing looks users up by email)
  displayName  string

documents/{id}
  title        string (1–200 chars)
  content      string: Tiptap JSON, serialized
  ownerId      string (uid)
  ownerEmail   string (denormalized for the dashboard)
  sharedWith   string[] (uids with editor access)
  version      number (starts at 1, +1 on every content/title save)
  createdAt    timestamp
  updatedAt    timestamp
```

- **Content as a string**: Tiptap JSON nests deeply (lists in lists); Firestore limits map nesting to 20 levels. A string also keeps reads and writes atomic. Content is capped at 900,000 characters to stay under Firestore's 1 MiB document limit.
- **Queries**: `ownerId ==` for "My documents", `sharedWith array-contains` for "Shared with me". Both are single-field queries, so no composite indexes are needed. Sorting by `updatedAt` happens in memory, which is fine at this scale.
- **Sharing does not bump `version`**: version tracks the editable content (title and body), so sharing changes never cause a spurious conflict for someone who is typing.

## Access model

| Action | Owner | Shared user (editor) | Anyone else |
|---|---|---|---|
| Read, edit, rename, export | yes | yes | 404 |
| Share, revoke, delete | yes | 403 | 404 |

- **404 for strangers**, so the API does not confirm that a document id exists.
- **Checks run inside the transaction** for updates, share and revoke, on the freshly read document, so a revoke that lands mid-request is respected.
- **The owner list of collaborators** (`sharedWith` with emails) is only returned to the owner.
- **Sharing** is by email to an existing account. Unknown email is a 404 `USER_NOT_FOUND`, sharing with yourself is a 400, a duplicate share is a 409, each with a readable message.
- **Firestore security rules deny everything** (`firestore.rules`). Browsers never read Firestore directly; the Admin SDK on the server bypasses rules. A leaked client token therefore gives no direct database access. The end-to-end suite verifies this against the emulator: Alice's own token gets 403 reading her own document directly.
- **No public sign-up**: the login page has no sign-up form; accounts come from `npm run seed` or an admin. (Disable sign-up in the Firebase console too; see README.)

## Saving and concurrency

- **Optimistic concurrency**: `PATCH` sends the version the client last saw. The server reads, checks and writes in one Firestore transaction; a mismatch is a 409. Nobody silently overwrites someone else.
- **Autosave** (`src/lib/editor/autosave.ts`) is a small framework-free class, unit-tested with fake timers:
  - saves 1 s after typing stops, or immediately on Ctrl/Cmd+S;
  - never more than one request in flight; edits made during a save are saved right after it;
  - failure → "Save failed" + Retry, changes kept;
  - 409 → "Edited elsewhere" + Reload; autosave stops so it cannot clobber the newer version; Reload first warns that unsaved text will be discarded and offers to copy it.
- **Leaving** with unsaved changes triggers the browser's `beforeunload` prompt, and the in-app "Documents" link asks for confirmation.

## Import

- `.txt`, `.md`, `.docx` only, 1 MB max. Extension and size are checked in the browser (instant feedback) and again on the server (enforcement).
- Files are parsed **in memory** and stored as document content. There is no Firebase Cloud Storage (it requires the paid Blaze plan).
- `.txt` → one paragraph per line; nothing is interpreted as markup.
- `.md` → `marked` → HTML; `.docx` → `mammoth` → HTML (underline mapped explicitly, since mammoth drops it by default).
- HTML → Tiptap JSON through the **editor's own schema** (`@tiptap/html/server`, happy-dom with JavaScript disabled). Anything the schema does not define (scripts, images, tables, styles, event handlers) is dropped.
- Empty, undecodable, corrupt or too-large-after-conversion files are rejected with a clear message.

## Tradeoffs

| Decision | Alternative | Why |
|---|---|---|
| Last-write-wins is **rejected** (409) | Real-time merge (Yjs/CRDT) | Out of scope; 409 + reload is honest and safe. |
| Client-side auth guard | Server-side session cookies | All data is behind the token-checked API anyway; the guard is only UX. Avoids a cookie/session layer. |
| Whole-document PATCH | Operational diffs | Simple; documents are small. |
| Single "editor" role | Viewer/commenter roles | Out of scope per the brief. |
| In-memory sort | Composite indexes + `orderBy` | Fewer moving parts at this scale. |
| `firebase-admin` in Route Handlers (Node runtime) | Edge runtime | Admin SDK needs Node APIs. |
| Token verification with `jose` instead of `firebase-admin/auth` | Admin `verifyIdToken()` | On Vercel, `firebase-admin/auth` failed to load (`ERR_REQUIRE_ESM`: its dependency `jwks-rsa` `require()`s the ESM-only `jose` 6). Verifying the JWT directly is a small, well-documented procedure and is unit-tested. The emulator path still uses the Admin SDK, because emulator tokens are unsigned. |

## Scope cuts (deliberate)

Real-time co-editing, presence, comments, version history, viewer roles, public links, attachments and images, public registration, rich `.docx` fidelity (tables, colors, fonts), and PDF export.

## Testing

- **Unit and API** (`npm test`, Vitest): permission matrix for every role × action; every API route exercised through the real route handlers with in-memory repositories (auth, validation, 403/404/409, sharing rules, revoke, delete); import conversions (including a real `.docx` built in memory); autosave guarantees; Markdown export.
- **End-to-end** (`npm run test:e2e`, Playwright): real Chromium against `next dev` and the **Firebase Auth + Firestore emulators**, with the real seed script. Covers the full Alice/Bob flow, conflict handling, offline failure and retry, unsaved-changes warning, all three imports, export, revoke, delete, Firestore rules, and the API rules through the real Admin SDK.
- **CI** (GitHub Actions): lint, type check, unit tests and build on every push and PR.
