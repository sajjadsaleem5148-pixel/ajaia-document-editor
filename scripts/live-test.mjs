// Live end-to-end API test against a deployed instance, with real Firebase
// accounts and real Firestore data. Nothing is mocked.
//
//   node --env-file=.env.local scripts/live-test.mjs [baseUrl]
//
// Needs NEXT_PUBLIC_FIREBASE_API_KEY and NEXT_PUBLIC_DEMO_PASSWORD. Signs in
// alice, bob and test01..test20 (password = demo password) and sajjad@isle.com
// (TEST_SAJJAD_PASSWORD, default 123123123). Temporary documents are deleted
// at the end; a small set of sample documents is kept (idempotently) so the
// accounts have realistic data to look at.
import JSZip from "jszip";

const BASE = (process.argv[2] ?? process.env.LIVE_URL ?? "https://ajaia-document-editor-rho.vercel.app").replace(/\/$/, "");
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const DEMO_PW = process.env.NEXT_PUBLIC_DEMO_PASSWORD;
const SAJJAD_PW = process.env.TEST_SAJJAD_PASSWORD ?? "123123123";
if (!API_KEY || !DEMO_PW) {
  console.error("Set NEXT_PUBLIC_FIREBASE_API_KEY and NEXT_PUBLIC_DEMO_PASSWORD (e.g. --env-file=.env.local).");
  process.exit(2);
}

// ---------- tiny test harness ----------
const results = [];
let current = null;
async function test(name, fn) {
  current = { name, checks: 0 };
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started, checks: current.checks });
    console.log(`  PASS  ${name}  (${current.checks} checks, ${Date.now() - started} ms)`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.log(`  FAIL  ${name}\n        ${e.message}`);
  }
}
function expect(cond, message) {
  current.checks++;
  if (!cond) throw new Error(message);
}
function expectStatus(res, status, what) {
  expect(res.status === status, `${what}: expected ${status}, got ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
}

// ---------- helpers ----------
async function firebaseSignIn(email, password) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`sign-in ${email}: ${j.error?.message}`);
  return { email, uid: j.localId, token: j.idToken };
}

async function api(user, method, path, body, { raw = false, headers = {} } = {}) {
  const h = { ...headers };
  if (user) h.Authorization = `Bearer ${user.token ?? user}`;
  let payload = body;
  if (body !== undefined && !raw && !(body instanceof FormData)) {
    h["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}/api${path}`, { method, headers: h, body: payload });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: res.status, body: parsed };
}

const doc = (...paragraphs) => ({
  type: "doc",
  content: paragraphs.map((p) => (typeof p === "string" ? { type: "paragraph", content: [{ type: "text", text: p }] } : p)),
});
const docText = (d) => JSON.stringify(d);

function upload(user, name, bytes, type = "application/octet-stream") {
  const fd = new FormData();
  fd.append("file", new Blob([bytes], { type }), name);
  return api(user, "POST", "/documents/import", fd);
}

async function makeDocx(bodyXml) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyXml}</w:body></w:document>`);
  return zip.generateAsync({ type: "uint8array" });
}

const temp = []; // [user, id] documents to delete at the end
const RUN = new Date().toISOString().replace(/[:.]/g, "-");
const U = {};

console.log(`Live test against ${BASE}  (run ${RUN})\n`);

// ---------- tests ----------
await test("01 Server is configured (/api/health ok)", async () => {
  const r = await api(null, "GET", "/health");
  expectStatus(r, 200, "health");
  expect(r.body?.ok === true, `health not ok: ${JSON.stringify(r.body)}`);
});

await test("02 Pages load publicly (/login, /, /documents/x)", async () => {
  for (const p of ["/login", "/", "/documents/does-not-exist"]) {
    const r = await fetch(BASE + p);
    expect(r.status === 200, `${p} -> ${r.status}`);
    expect((await r.text()).includes("Ajaia Docs"), `${p} has no app title`);
  }
});

await test("03 API rejects missing and forged tokens with 401", async () => {
  expectStatus(await api(null, "GET", "/documents"), 401, "no token");
  expectStatus(await api("abc.def.ghi", "GET", "/documents"), 401, "garbage token");
  const fake = Buffer.from(JSON.stringify({ alg: "RS256", kid: "x" })).toString("base64url") + "." +
    Buffer.from(JSON.stringify({ sub: "x", aud: "x" })).toString("base64url") + ".sig";
  expectStatus(await api(fake, "GET", "/me"), 401, "forged JWT");
});

await test("04 All 23 accounts sign in with Firebase Auth", async () => {
  const accounts = [["alice", "alice@ajaia.test", DEMO_PW], ["bob", "bob@ajaia.test", DEMO_PW], ["sajjad", "sajjad@isle.com", SAJJAD_PW]];
  for (let i = 1; i <= 20; i++) { const n = String(i).padStart(2, "0"); accounts.push([`t${n}`, `test${n}@ajaia.test`, DEMO_PW]); }
  await Promise.all(accounts.map(async ([k, email, pw]) => { U[k] = await firebaseSignIn(email, pw); current.checks++; }));
  expect(Object.keys(U).length === 23, "not all signed in");
});

await test("05 Every account registers its profile in Firestore (POST /api/me)", async () => {
  await Promise.all(Object.values(U).map(async (u) => {
    const r = await api(u, "POST", "/me");
    expectStatus(r, 200, `profile ${u.email}`);
    expect(r.body.uid === u.uid && r.body.email === u.email, `profile mismatch for ${u.email}`);
    const me = await api(u, "GET", "/me");
    expect(me.body?.uid === u.uid, `GET /me uid mismatch for ${u.email}`);
  }));
});

let A; // Alice's main temp document
await test("06 Create, read back and list a document", async () => {
  const content = doc({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Live test" }] }, "Hello from the live test.");
  const r = await api(U.alice, "POST", "/documents", { title: `Live test ${RUN}`, content });
  expectStatus(r, 201, "create");
  A = r.body; temp.push([U.alice, A.id]);
  expect(A.version === 1 && A.role === "owner" && A.ownerEmail === "alice@ajaia.test", "bad create response");
  const g = await api(U.alice, "GET", `/documents/${A.id}`);
  expectStatus(g, 200, "get");
  expect(docText(g.body.content) === docText(content), "content did not round-trip");
  const l = await api(U.alice, "GET", "/documents");
  expect(l.body.owned.some((d) => d.id === A.id), "new document missing from My documents");
});

await test("07 Edit content and rename with version bump; formatting persists", async () => {
  const content = doc({ type: "paragraph", content: [
    { type: "text", text: "bold", marks: [{ type: "bold" }] }, { type: "text", text: " italic", marks: [{ type: "italic" }] },
    { type: "text", text: " underline", marks: [{ type: "underline" }] }] },
    { type: "bulletList", content: [{ type: "listItem", content: [doc("item one").content[0]] }] });
  const r = await api(U.alice, "PATCH", `/documents/${A.id}`, { version: 1, title: "Renamed live test", content });
  expectStatus(r, 200, "patch");
  expect(r.body.version === 2 && r.body.title === "Renamed live test", "version/title not updated");
  const g = await api(U.alice, "GET", `/documents/${A.id}`);
  expect(docText(g.body.content) === docText(content), "formatted content did not persist");
});

await test("08 Stale save is rejected with 409 (optimistic concurrency)", async () => {
  const r = await api(U.alice, "PATCH", `/documents/${A.id}`, { version: 1, content: doc("stale") });
  expectStatus(r, 409, "stale patch");
  expect(r.body?.error?.code === "CONFLICT", "wrong error code");
});

await test("09 Two simultaneous saves on the same version: exactly one wins", async () => {
  const [a, b] = await Promise.all([
    api(U.alice, "PATCH", `/documents/${A.id}`, { version: 2, content: doc("writer A") }),
    api(U.alice, "PATCH", `/documents/${A.id}`, { version: 2, content: doc("writer B") }),
  ]);
  const codes = [a.status, b.status].sort();
  expect(codes[0] === 200 && codes[1] === 409, `expected one 200 and one 409, got ${codes}`);
});

await test("10 Stranger cannot see, edit or delete (404)", async () => {
  expectStatus(await api(U.bob, "GET", `/documents/${A.id}`), 404, "bob get before share");
  expectStatus(await api(U.bob, "PATCH", `/documents/${A.id}`, { version: 3, content: doc("x") }), 404, "bob patch");
  expectStatus(await api(U.bob, "DELETE", `/documents/${A.id}`), 404, "bob delete");
  const l = await api(U.bob, "GET", "/documents");
  expect(!l.body.shared.some((d) => d.id === A.id), "leaked into bob's list");
});

await test("11 Share by email; editor sees it under Shared with me and can edit", async () => {
  const s = await api(U.alice, "POST", `/documents/${A.id}/shares`, { email: "  BOB@ajaia.test " });
  expectStatus(s, 201, "share");
  expect(s.body.sharedWith.some((c) => c.email === "bob@ajaia.test"), "bob not in sharedWith");
  const l = await api(U.bob, "GET", "/documents");
  expect(l.body.shared.some((d) => d.id === A.id && d.role === "editor"), "not in bob's shared list");
  const g = await api(U.bob, "GET", `/documents/${A.id}`);
  expectStatus(g, 200, "bob get");
  expect(Array.isArray(g.body.sharedWith) && g.body.sharedWith.length === 0, "editor should not see collaborator list");
  const e = await api(U.bob, "PATCH", `/documents/${A.id}`, { version: g.body.version, content: doc("Bob was here") });
  expectStatus(e, 200, "bob edit");
  const back = await api(U.alice, "GET", `/documents/${A.id}`);
  expect(docText(back.body.content).includes("Bob was here"), "alice does not see bob's edit");
});

await test("12 Editor can rename but cannot share, revoke or delete (403)", async () => {
  const g = await api(U.bob, "GET", `/documents/${A.id}`);
  expectStatus(await api(U.bob, "PATCH", `/documents/${A.id}`, { version: g.body.version, title: "Renamed by Bob" }), 200, "bob rename");
  expectStatus(await api(U.bob, "POST", `/documents/${A.id}/shares`, { email: "test01@ajaia.test" }), 403, "bob share");
  expectStatus(await api(U.bob, "DELETE", `/documents/${A.id}/shares/${U.bob.uid}`), 403, "bob revoke");
  expectStatus(await api(U.bob, "DELETE", `/documents/${A.id}`), 403, "bob delete");
});

await test("13 Share errors: unknown email, yourself, duplicate, invalid email", async () => {
  const unknown = await api(U.alice, "POST", `/documents/${A.id}/shares`, { email: `nobody-${Date.now()}@example.com` });
  expect(unknown.status === 404 && unknown.body.error.code === "USER_NOT_FOUND", `unknown: ${unknown.status}`);
  const self = await api(U.alice, "POST", `/documents/${A.id}/shares`, { email: "alice@ajaia.test" });
  expectStatus(self, 400, "self share");
  const dup = await api(U.alice, "POST", `/documents/${A.id}/shares`, { email: "bob@ajaia.test" });
  expectStatus(dup, 409, "duplicate share");
  const bad = await api(U.alice, "POST", `/documents/${A.id}/shares`, { email: "not-an-email" });
  expect(bad.status === 400 && bad.body.error.code === "VALIDATION_ERROR", `invalid email: ${bad.status}`);
});

await test("14 Revoke access: editor loses access immediately", async () => {
  const r = await api(U.alice, "DELETE", `/documents/${A.id}/shares/${U.bob.uid}`);
  expectStatus(r, 200, "revoke");
  expectStatus(await api(U.bob, "GET", `/documents/${A.id}`), 404, "bob after revoke");
  const l = await api(U.bob, "GET", "/documents");
  expect(!l.body.shared.some((d) => d.id === A.id), "still in bob's list");
});

await test("15 Input validation: bad JSON, bad content, unknown fields, bad id, empty patch", async () => {
  expectStatus(await api(U.alice, "POST", "/documents", "{not json", { raw: true, headers: { "Content-Type": "application/json" } }), 400, "bad json");
  expectStatus(await api(U.alice, "POST", "/documents", { content: { type: "nope" } }), 400, "bad content");
  expectStatus(await api(U.alice, "POST", "/documents", { title: "x", evil: true }), 400, "unknown field");
  expectStatus(await api(U.alice, "POST", "/documents", { title: "x".repeat(201) }), 400, "title too long");
  expectStatus(await api(U.alice, "POST", "/documents", { content: doc({ type: "script", content: [] }) }), 400, "unknown node type");
  const badId = await api(U.alice, "GET", "/documents/..%2F..%2Fusers");
  expect(badId.status === 400 || badId.status === 404, `bad id -> ${badId.status}`);
  expectStatus(await api(U.alice, "PATCH", `/documents/${A.id}`, { version: 1 }), 400, "empty patch");
});

await test("16 Import .txt, .md and .docx into new documents", async () => {
  const txt = await upload(U.alice, "meeting_notes.txt", new TextEncoder().encode("Line one\nLine two"), "text/plain");
  expectStatus(txt, 201, "txt"); temp.push([U.alice, txt.body.id]);
  expect(txt.body.title === "meeting notes" && docText(txt.body.content).includes("Line two"), "txt content/title wrong");

  const md = await upload(U.alice, "plan.md", new TextEncoder().encode("# Plan\n\n- **bold** item\n- *italic* item\n\n<script>alert(1)</script>"), "text/markdown");
  expectStatus(md, 201, "md"); temp.push([U.alice, md.body.id]);
  const mdJson = docText(md.body.content);
  expect(mdJson.includes('"heading"') && mdJson.includes('"bulletList"') && mdJson.includes('"bold"'), "md formatting lost");
  expect(!mdJson.includes("alert(1)") || !mdJson.includes("script"), "script survived import");

  const docx = await upload(U.alice, "report.docx", await makeDocx(
    `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Quarterly report</w:t></w:r></w:p>` +
    `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Bold</w:t></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t xml:space="preserve"> underlined</w:t></w:r></w:p>`),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  expectStatus(docx, 201, "docx"); temp.push([U.alice, docx.body.id]);
  const dj = docText(docx.body.content);
  expect(dj.includes("Quarterly report") && dj.includes('"bold"') && dj.includes('"underline"'), "docx formatting lost");
});

await test("17 Import rejections: unsupported type, too large, empty, corrupt .docx", async () => {
  const pdf = await upload(U.alice, "file.pdf", new TextEncoder().encode("%PDF-1.4"));
  expect(pdf.status === 415 && pdf.body.error.code === "UNSUPPORTED_FILE", `pdf -> ${pdf.status}`);
  const big = await upload(U.alice, "big.txt", new Uint8Array(1024 * 1024 + 10).fill(97));
  expect(big.status === 413, `big -> ${big.status}`);
  const empty = await upload(U.alice, "empty.txt", new Uint8Array(0));
  expect(empty.status === 422 || empty.status === 400, `empty -> ${empty.status}`);
  const corrupt = await upload(U.alice, "broken.docx", new TextEncoder().encode("not a zip"));
  expect(corrupt.status === 422 && corrupt.body.error.code === "IMPORT_FAILED", `corrupt -> ${corrupt.status}`);
});

await test("18 Twenty users: each creates a document and shares it with the next user", async () => {
  const ids = {};
  for (let i = 1; i <= 20; i++) {
    const me = U[`t${String(i).padStart(2, "0")}`];
    const next = U[`t${String((i % 20) + 1).padStart(2, "0")}`];
    const c = await api(me, "POST", "/documents", { title: `Ring doc ${i} ${RUN}`, content: doc(`Written by test user ${i}`) });
    expectStatus(c, 201, `create ${i}`); temp.push([me, c.body.id]); ids[i] = c.body.id;
    expectStatus(await api(me, "POST", `/documents/${c.body.id}/shares`, { email: next.email }), 201, `share ${i}`);
  }
  for (let i = 1; i <= 20; i++) {
    const me = U[`t${String(i).padStart(2, "0")}`];
    const prev = ((i + 18) % 20) + 1; // the user who shared with me
    const stranger = ((i + 9) % 20) + 1; // neither mine nor shared with me
    const l = await api(me, "GET", "/documents");
    expect(l.body.owned.some((d) => d.id === ids[i]), `user ${i} missing own doc`);
    expect(l.body.shared.some((d) => d.id === ids[prev]), `user ${i} missing doc shared by ${prev}`);
    const g = await api(me, "GET", `/documents/${ids[prev]}`);
    expectStatus(g, 200, `user ${i} reads doc ${prev}`);
    expectStatus(await api(me, "PATCH", `/documents/${ids[prev]}`, { version: g.body.version, content: doc(`Written by test user ${prev}`, `Edited by test user ${i}`) }), 200, `user ${i} edits doc ${prev}`);
    expectStatus(await api(me, "GET", `/documents/${ids[stranger]}`), 404, `user ${i} must not read doc ${stranger}`);
  }
  for (let i = 1; i <= 20; i++) {
    const owner = U[`t${String(i).padStart(2, "0")}`];
    const g = await api(owner, "GET", `/documents/${ids[i]}`);
    expect(docText(g.body.content).includes(`Edited by test user ${(i % 20) + 1}`), `owner ${i} does not see collaborator's edit`);
  }
});

await test("19 Owner deletes a document; it is gone for owner and collaborators", async () => {
  const c = await api(U.alice, "POST", "/documents", { title: `Delete me ${RUN}` });
  expectStatus(c, 201, "create");
  expectStatus(await api(U.alice, "POST", `/documents/${c.body.id}/shares`, { email: "bob@ajaia.test" }), 201, "share");
  expectStatus(await api(U.alice, "DELETE", `/documents/${c.body.id}`), 204, "delete");
  expectStatus(await api(U.alice, "GET", `/documents/${c.body.id}`), 404, "alice after delete");
  expectStatus(await api(U.bob, "GET", `/documents/${c.body.id}`), 404, "bob after delete");
  expectStatus(await api(U.alice, "DELETE", `/documents/${c.body.id}`), 404, "double delete");
});

await test("20 Sample data exists for the demo accounts (kept, idempotent)", async () => {
  async function ensure(owner, title, content, shareWith) {
    const l = await api(owner, "GET", "/documents");
    let d = l.body.owned.find((x) => x.title === title);
    if (!d) {
      const c = await api(owner, "POST", "/documents", { title, content });
      expectStatus(c, 201, `create ${title}`); d = c.body;
    }
    const full = await api(owner, "GET", `/documents/${d.id}`);
    for (const who of shareWith) {
      if (!full.body.sharedWith.some((c) => c.email === who.email)) {
        expectStatus(await api(owner, "POST", `/documents/${d.id}/shares`, { email: who.email }), 201, `share ${title} with ${who.email}`);
      }
    }
    return d.id;
  }
  const welcome = await ensure(U.alice, "Welcome to Ajaia Docs", doc(
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Welcome to Ajaia Docs" }] },
    "This document is owned by Alice and shared with Bob and Sajjad. Edit it and watch it save automatically.",
    { type: "bulletList", content: ["Bold, italic and underline", "Headings and lists", "Share by email, import .txt/.md/.docx, export Markdown"].map((t) => ({ type: "listItem", content: [doc(t).content[0]] })) }),
    [U.bob, U.sajjad]);
  await ensure(U.bob, "Bob's project notes", doc("Notes owned by Bob, shared with Alice."), [U.alice]);
  await ensure(U.sajjad, "Sajjad's test document", doc("Owned by Sajjad, shared with Alice and Bob."), [U.alice, U.bob]);
  const s = await api(U.sajjad, "GET", "/documents");
  expect(s.body.shared.some((d) => d.id === welcome), "sajjad cannot see Welcome");
  expect(s.body.owned.some((d) => d.title === "Sajjad's test document"), "sajjad's doc missing");
});

await test("21 Firestore denies direct client access (rules published)", async () => {
  const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "ajaia-document-editor";
  const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  for (const [who, headers] of [["anonymous", {}], ["alice's own token", { Authorization: `Bearer ${U.alice.token}` }]]) {
    const read = await fetch(`${base}/users/${U.alice.uid}`, { headers });
    expect(read.status === 403, `${who} read -> ${read.status}`);
    const write = await fetch(`${base}/documents?documentId=hack-${Date.now()}`, {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ fields: {} }),
    });
    expect(write.status === 403, `${who} write -> ${write.status}`);
  }
});

// ---------- cleanup ----------
let cleaned = 0;
for (const [owner, id] of temp) {
  const r = await api(owner, "DELETE", `/documents/${id}`);
  if (r.status === 204 || r.status === 404) cleaned++;
}
console.log(`\nCleanup: deleted ${cleaned}/${temp.length} temporary documents.`);

const passed = results.filter((r) => r.ok).length;
const checks = results.reduce((n, r) => n + (r.checks ?? 0), 0);
console.log(`\n${passed}/${results.length} tests passed (${checks} assertions) against ${BASE}`);
process.exit(passed === results.length ? 0 : 1);
