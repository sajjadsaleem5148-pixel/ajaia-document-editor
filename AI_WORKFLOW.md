# AI workflow

> Draft written by the AI from [AI_NOTES_LOG.md](AI_NOTES_LOG.md). **Please correct anything that does not match your experience** before submitting. The developer's own decisions are marked as such.

## Tools used

- **Claude Code** (Claude Opus 5.5) in VS Code, as a pair programmer that wrote most of the code, ran the checks, and kept the log.
- **Official docs bundled with the installed packages** instead of model memory: the Next.js 16 docs in `node_modules/next/dist/docs`, the `@tiptap/html` server build, mammoth's README, and the published versions from `npm view`.
- **Vitest** and **Playwright** with the **Firebase emulators** to verify behaviour rather than trust generated code.

## Where AI sped things up

- Scaffolding (Next.js 16, Tailwind v4, shadcn/ui) and wiring Firebase client and Admin SDKs.
- Layered server code (route handler → service → pure permissions → repository) with an in-memory repository, so the whole API is tested without credentials.
- An exhaustive permission-matrix test, API tests for every route, and a Playwright suite covering the full Alice/Bob flow.
- The autosave state machine, written as a framework-free class so its "one save at a time" guarantee could be unit-tested with fake timers.
- Docs: README setup steps, architecture notes, this file.

## What was changed or rejected

**Decisions by the developer**
- Dropped git: no repository clone or per-phase commits in this session (git was not installed). Deployment therefore goes through the Vercel CLI or a later push.
- Asked to run all remaining phases without stopping between them.

**AI output that verification caught and that was then fixed**
- `tsc` failed on a generated Next.js type (`LayoutProps`); the type-check script now runs `next typegen` first.
- `next build` ran an API handler during prerendering, which initialized Firebase Admin before checking for a token and logged a credentials error. The auth wrapper now rejects token-less requests before loading any dependency, so builds need no secrets.
- `.gitignore`'s `.env*` also hid `.env.example`; added an exception.
- The first autosave hook was rejected by the React lint rules (a callback referencing itself, and refs read during render). It was rewritten as a plain class plus a thin hook, which also made it testable.
- A stale-cache bug: the editor's cached document kept the old version number after saving, so reopening a document from the dashboard would have caused a false conflict. The editor now always loads a fresh copy.
- Word underline was silently lost on `.docx` import. A unit test caught it; mammoth needs an explicit `u => u` style map (documented in its README).
- shadcn installed an unfamiliar `cn` package; checked it is shadcn's own before keeping it.
- npm 11 blocked install scripts; approved only esbuild, protobufjs and @firebase/util.

## How it was verified

- `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` after each phase; results recorded in the log.
- Unit and API tests run against in-memory repositories (no Firebase credentials).
- End-to-end tests in Chromium against the Firebase Auth and Firestore emulators, using the real seed script. **These have not completed a full run**: on the dev machine, files kept being deleted from `node_modules` (and from the downloaded Java) by something outside the project. One partial run booted everything and exercised the login page; a test-selector bug found there was fixed. The suite is wired into GitHub Actions as the `e2e` job.
- **Not verified by the AI:** the live Vercel deployment and the real Firebase project. Those need the service-account key and Vercel access, which stay with the developer. See SUBMISSION.md.
