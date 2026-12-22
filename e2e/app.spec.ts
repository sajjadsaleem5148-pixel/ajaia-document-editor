import { expect, test, type Browser, type Page } from "@playwright/test";
import JSZip from "jszip";

import { E2E_ENV } from "../playwright.config";

type Who = "Alice" | "Bob" | "Carol";
const EMAIL: Record<Who, string> = {
  Alice: "alice@ajaia.test",
  Bob: "bob@ajaia.test",
  Carol: "carol@ajaia.test",
};

async function signIn(page: Page, who: Who) {
  await page.goto("/login");
  if (who === "Carol") {
    // Carol has no demo button: use the form.
    await page.getByLabel("Email").fill(EMAIL.Carol);
    await page.getByLabel("Password").fill(E2E_ENV.NEXT_PUBLIC_DEMO_PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  } else {
    await page.getByRole("button", { name: `Sign in as ${who}` }).click();
  }
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
}

async function newSession(browser: Browser, who: Who) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, who);
  return { context, page };
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const saveStatus = (page: Page) => page.getByTestId("save-status");
const expectSaved = (page: Page) => expect(saveStatus(page)).toHaveAttribute("data-status", "saved");
const myDocs = (page: Page) => page.getByRole("region", { name: /My documents/ });
const sharedDocs = (page: Page) => page.getByRole("region", { name: /Shared with me/ });

async function createDoc(page: Page, title: string) {
  await page.getByRole("button", { name: "New document" }).click();
  await expect(page).toHaveURL(/\/documents\/[A-Za-z0-9_-]+$/);
  await expect(body(page)).toBeVisible();
  const titleInput = page.getByLabel("Document title");
  await titleInput.fill(title);
  await expectSaved(page);
  return page.url().split("/").pop()!;
}

async function uploadFile(page: Page, name: string, data: Buffer | string, mimeType = "application/octet-stream") {
  await page.getByTestId("import-input").setInputFiles({
    name,
    mimeType,
    buffer: typeof data === "string" ? Buffer.from(data) : data,
  });
}

async function makeDocx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>` +
      `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Word heading</w:t></w:r></w:p>` +
      `<w:p><w:r><w:t xml:space="preserve">Plain and </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>bold from Word</w:t></w:r></w:p>` +
      `</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

test("login page: demo buttons, bad password, no sign-up", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Sign in as Alice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in as Bob" })).toBeVisible();
  await expect(page.getByText(/no public sign-up/i)).toBeVisible();

  await page.getByLabel("Email").fill(EMAIL.Alice);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // Scoped to the form: Next.js also renders an empty role="alert" route announcer.
  await expect(page.locator("form").getByRole("alert")).toHaveText("Email or password is incorrect.");
});

test("signed-out users are redirected to login, and the API rejects them", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  const res = await request.get("/api/documents");
  expect(res.status()).toBe(401);
  expect(await res.json()).toEqual({ error: { code: "UNAUTHENTICATED", message: expect.any(String) } });
});

test("firestore rules deny direct client access, even for the owner", async ({ request }) => {
  // Sign in as Alice against the Auth emulator to get a real ID token.
  const signInRes = await request.post(
    `http://${E2E_ENV.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
    { data: { email: EMAIL.Alice, password: E2E_ENV.NEXT_PUBLIC_DEMO_PASSWORD, returnSecureToken: true } },
  );
  const { idToken } = await signInRes.json();
  expect(idToken).toBeTruthy();

  const base = `http://${E2E_ENV.FIRESTORE_EMULATOR_HOST}/v1/projects/${E2E_ENV.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  const read = await request.get(`${base}/documents/welcome-sample`, { headers: { Authorization: `Bearer ${idToken}` } });
  expect(read.status()).toBe(403);
  const list = await request.get(`${base}/users`, { headers: { Authorization: `Bearer ${idToken}` } });
  expect(list.status()).toBe(403);
});

test("seeded data: Alice owns the sample, Bob sees it as shared", async ({ browser }) => {
  const alice = await newSession(browser, "Alice");
  await expect(myDocs(alice.page).getByRole("link", { name: "Welcome to Ajaia Docs" })).toBeVisible();
  await expect(sharedDocs(alice.page).getByText("Nothing has been shared with you yet.")).toBeVisible();

  const bob = await newSession(browser, "Bob");
  const shared = sharedDocs(bob.page);
  await expect(shared.getByRole("link", { name: "Welcome to Ajaia Docs" })).toBeVisible();
  await expect(shared.getByText(`Owner: ${EMAIL.Alice}`)).toBeVisible();
  await expect(shared.getByText(/Updated /)).toBeVisible();
  await expect(myDocs(bob.page).getByText(/no documents yet/)).toBeVisible();
  // Bob is not the owner: no delete menu on the shared row.
  await expect(shared.getByRole("button", { name: /Actions for/ })).toHaveCount(0);
  await alice.context.close();
  await bob.context.close();
});

test("full flow: create, format, autosave, refresh, share, other user edits", async ({ browser }) => {
  const alice = await newSession(browser, "Alice");
  const page = alice.page;
  const id = await createDoc(page, "Launch plan");

  // Format with toolbar buttons and keyboard shortcuts.
  await body(page).click();
  await page.getByRole("button", { name: "Heading 1" }).click();
  await expect(page.getByRole("button", { name: "Heading 1" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("Launch goals");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Normal text" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("This is ");
  await page.keyboard.press("Control+b");
  await expect(page.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("bold");
  await page.keyboard.press("Control+b");
  await page.keyboard.type(" and ");
  await page.keyboard.press("Control+i");
  await page.keyboard.type("italic");
  await page.keyboard.press("Control+i");
  await page.keyboard.type(" and ");
  await page.keyboard.press("Control+u");
  await page.keyboard.type("underlined");
  await page.keyboard.press("Control+u");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Bulleted list" }).click();
  await page.keyboard.type("First bullet");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second bullet");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // leave the list
  await page.getByRole("button", { name: "Numbered list" }).click();
  await page.keyboard.type("Step one");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Heading 2" }).click();
  await page.keyboard.type("Subheading two");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+Alt+3");
  await page.keyboard.type("Subheading three");

  // Autosave: shows unsaved, then saving, then saved, without any action.
  await expect(saveStatus(page)).toHaveAttribute("data-status", /dirty|saving/);
  await expectSaved(page);

  // Undo/redo work and are reflected in the content.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(body(page).locator("h3")).toHaveCount(0);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(body(page).locator("h3")).toHaveText("Subheading three");
  await expectSaved(page);

  // Refresh: everything persisted, with formatting.
  await page.reload();
  await expect(page.getByLabel("Document title")).toHaveValue("Launch plan");
  await expect(body(page).locator("h1")).toHaveText("Launch goals");
  await expect(body(page).locator("h2")).toHaveText("Subheading two");
  await expect(body(page).locator("h3")).toHaveText("Subheading three");
  await expect(body(page).locator("strong")).toHaveText("bold");
  await expect(body(page).locator("em")).toHaveText("italic");
  await expect(body(page).locator("u")).toHaveText("underlined");
  await expect(body(page).locator("ul > li")).toHaveCount(2);
  await expect(body(page).locator("ol > li")).toHaveText(["Step one"]);

  // Share with Bob, including the error cases.
  await page.getByRole("button", { name: "Share" }).click();
  const dialog = page.getByRole("dialog", { name: "Share document" });
  await expect(dialog.getByText("Only you can open this document.")).toBeVisible();
  const email = dialog.getByLabel("Email address");

  await email.fill("nobody@ajaia.test");
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("No account found for nobody@ajaia.test");

  await email.fill(EMAIL.Alice);
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("can't share it with yourself");

  await email.fill(EMAIL.Bob.toUpperCase());
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByText(EMAIL.Bob)).toBeVisible();

  await email.fill(EMAIL.Bob);
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("already shared");
  await page.keyboard.press("Escape");

  // Bob opens it from "Shared with me", edits and renames.
  const bob = await newSession(browser, "Bob");
  await sharedDocs(bob.page).getByRole("link", { name: "Launch plan" }).click();
  await expect(body(bob.page).locator("h1")).toHaveText("Launch goals");
  await expect(bob.page.getByText(`Shared by ${EMAIL.Alice}`)).toBeVisible();
  await expect(bob.page.getByRole("button", { name: "Share" })).toHaveCount(0);
  await body(bob.page).locator("h1").click();
  await bob.page.keyboard.press("End");
  await bob.page.keyboard.type(" (reviewed by Bob)");
  await bob.page.getByLabel("Document title").fill("Launch plan v2");
  await expectSaved(bob.page);

  // Alice sees Bob's changes after a refresh.
  await page.reload();
  await expect(page.getByLabel("Document title")).toHaveValue("Launch plan v2");
  await expect(body(page).locator("h1")).toHaveText("Launch goals (reviewed by Bob)");

  // The dashboard reflects the rename for both users.
  await page.goto("/");
  await expect(myDocs(page).getByRole("link", { name: "Launch plan v2" })).toBeVisible();

  // Carol, a stranger, cannot open it.
  const carol = await newSession(browser, "Carol");
  await carol.page.goto(`/documents/${id}`);
  await expect(carol.page.getByRole("heading", { name: "Document not found" })).toBeVisible();

  await alice.context.close();
  await bob.context.close();
  await carol.context.close();
});

test("Ctrl+S saves immediately", async ({ browser }) => {
  const { page, context } = await newSession(browser, "Alice");
  await createDoc(page, "Shortcut save");
  await body(page).click();
  await page.keyboard.type("Saved with the keyboard");
  await page.keyboard.press("Control+s");
  // Well under the 1 s debounce.
  await expect(saveStatus(page)).toHaveAttribute("data-status", "saved", { timeout: 900 });
  await page.reload();
  await expect(body(page)).toHaveText("Saved with the keyboard");
  await context.close();
});

test("concurrent edits: the stale editor gets a conflict and can reload", async ({ browser }) => {
  const alice = await newSession(browser, "Alice");
  const id = await createDoc(alice.page, "Conflict test");
  await alice.page.getByRole("button", { name: "Share" }).click();
  await alice.page.getByLabel("Email address").fill(EMAIL.Bob);
  await alice.page.getByRole("dialog").getByRole("button", { name: "Share", exact: true }).click();
  await expect(alice.page.getByRole("dialog").getByText(EMAIL.Bob)).toBeVisible();
  await alice.page.keyboard.press("Escape");

  const bob = await newSession(browser, "Bob");
  await bob.page.goto(`/documents/${id}`);
  await expect(body(bob.page)).toBeVisible();

  // Alice saves first.
  await body(alice.page).click();
  await alice.page.keyboard.type("Alice's version");
  await expectSaved(alice.page);

  // Bob, still on the old version, saves: 409 → conflict, not an overwrite.
  await body(bob.page).click();
  await bob.page.keyboard.type("Bob's stale version");
  await expect(saveStatus(bob.page)).toHaveAttribute("data-status", "conflict");
  await expect(bob.page.getByText("Edited elsewhere")).toBeVisible();

  // Reload warns about unsaved text first.
  await bob.page.getByRole("button", { name: "Reload" }).click();
  const confirm = bob.page.getByRole("alertdialog", { name: "Discard your unsaved changes?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Discard and reload" }).click();
  await expect(body(bob.page)).toHaveText("Alice's version");
  await expectSaved(bob.page);

  // After reloading, Bob can edit normally again.
  await body(bob.page).click();
  await bob.page.keyboard.press("End");
  await bob.page.keyboard.type(" + Bob");
  await expectSaved(bob.page);
  await alice.page.reload();
  await expect(body(alice.page)).toHaveText("Alice's version + Bob");

  await alice.context.close();
  await bob.context.close();
});

test("save failure shows Failed with a working Retry", async ({ browser }) => {
  const { page, context } = await newSession(browser, "Alice");
  await createDoc(page, "Offline test");
  await page.route("**/api/documents/*", (route) =>
    route.request().method() === "PATCH" ? route.abort("internetdisconnected") : route.continue(),
  );
  await body(page).click();
  await page.keyboard.type("Typed while offline");
  await expect(saveStatus(page)).toHaveAttribute("data-status", "error");
  await expect(page.getByText("Save failed")).toBeVisible();

  await page.unroute("**/api/documents/*");
  await page.getByRole("button", { name: "Retry" }).click();
  await expectSaved(page);
  await page.reload();
  await expect(body(page)).toHaveText("Typed while offline");
  await context.close();
});

test("leaving with unsaved changes asks for confirmation", async ({ browser }) => {
  const { page, context } = await newSession(browser, "Alice");
  await createDoc(page, "Leave test");
  // Hold saves so the change stays unsaved.
  await page.route("**/api/documents/*", async (route) => {
    if (route.request().method() === "PATCH") await new Promise((r) => setTimeout(r, 5000));
    await route.continue().catch(() => {});
  });
  await body(page).click();
  await page.keyboard.type("not saved yet");

  let message = "";
  page.once("dialog", async (dialog) => {
    message = dialog.message();
    await dialog.dismiss();
  });
  await page.getByRole("link", { name: "Documents" }).click();
  await expect.poll(() => message).toContain("unsaved changes");
  await expect(page).toHaveURL(/\/documents\//); // stayed on the page
  await context.close();
});

test("import .txt, .md and .docx; reject unsupported and oversized files", async ({ browser }) => {
  const { page, context } = await newSession(browser, "Alice");
  await expect(page.getByText(/Supported: \.txt, \.md and \.docx up to 1 MB/)).toBeVisible();

  // .txt: plain text, nothing interpreted as markup.
  await uploadFile(page, "meeting_notes.txt", "# not a heading\n**not bold**", "text/plain");
  await expect(page).toHaveURL(/\/documents\//);
  await expect(page.getByLabel("Document title")).toHaveValue("meeting notes");
  await expect(body(page).locator("p")).toHaveText(["# not a heading", "**not bold**"]);
  await expect(body(page).locator("h1, strong")).toHaveCount(0);

  // .md: formatting survives, scripts are dropped.
  await page.goto("/");
  await uploadFile(
    page,
    "Roadmap.md",
    "# Roadmap\n\nShip **fast** and *well*.\n\n- alpha\n- beta\n\n1. one\n2. two\n\n<script>window.__pwned = true</script>",
    "text/markdown",
  );
  await expect(page.getByLabel("Document title")).toHaveValue("Roadmap");
  await expect(body(page).locator("h1")).toHaveText("Roadmap");
  await expect(body(page).locator("strong")).toHaveText("fast");
  await expect(body(page).locator("em")).toHaveText("well");
  await expect(body(page).locator("ul > li")).toHaveText(["alpha", "beta"]);
  await expect(body(page).locator("ol > li")).toHaveText(["one", "two"]);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned)).toBeUndefined();
  await expect(body(page)).not.toContainText("__pwned");

  // .docx
  await page.goto("/");
  await uploadFile(page, "Quarterly.docx", await makeDocx());
  await expect(page.getByLabel("Document title")).toHaveValue("Quarterly");
  await expect(body(page).locator("h1")).toHaveText("Word heading");
  await expect(body(page).locator("strong")).toHaveText("bold from Word");

  // All three appear on the dashboard.
  await page.goto("/");
  for (const title of ["meeting notes", "Roadmap", "Quarterly"]) {
    await expect(myDocs(page).getByRole("link", { name: title })).toBeVisible();
  }

  // Rejected on the client before uploading.
  await uploadFile(page, "photo.png", "x");
  await expect(page.getByText('"photo.png" is not supported. Choose a .txt, .md or .docx file.')).toBeVisible();
  await uploadFile(page, "huge.txt", Buffer.alloc(1024 * 1024 + 1, 97));
  await expect(page.getByText('"huge.txt" is larger than 1 MB.')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  // Corrupt .docx: rejected by the server with a clear message.
  await uploadFile(page, "broken.docx", "definitely not a zip");
  await expect(page.getByText(/could not be read/)).toBeVisible();

  await context.close();
});

test("export to Markdown downloads the formatted document", async ({ browser }) => {
  const { page, context } = await newSession(browser, "Alice");
  await uploadFile(page, "Export me.md", "# Export me\n\nSome **bold** text.\n\n- item\n", "text/markdown");
  await expect(body(page).locator("h1")).toHaveText("Export me");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Export \.md/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("Export me.md");
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).toString("utf8")).toBe("# Export me\n\nSome **bold** text.\n\n- item\n");
  await context.close();
});

test("revoke and delete: owner only, with confirmation", async ({ browser }) => {
  const alice = await newSession(browser, "Alice");
  const id = await createDoc(alice.page, "To be removed");
  await alice.page.getByRole("button", { name: "Share" }).click();
  const dialog = alice.page.getByRole("dialog");
  await dialog.getByLabel("Email address").fill(EMAIL.Bob);
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByText(EMAIL.Bob)).toBeVisible();

  const bob = await newSession(browser, "Bob");
  await expect(sharedDocs(bob.page).getByRole("link", { name: "To be removed" })).toBeVisible();

  // Revoke: Bob loses access.
  await dialog.getByRole("button", { name: `Remove access for ${EMAIL.Bob}` }).click();
  await expect(dialog.getByText("Only you can open this document.")).toBeVisible();
  await bob.page.goto(`/documents/${id}`);
  await expect(bob.page.getByRole("heading", { name: "Document not found" })).toBeVisible();
  await alice.page.keyboard.press("Escape");

  // Delete with confirmation; cancel first.
  await alice.page.goto("/");
  const row = myDocs(alice.page).getByRole("listitem").filter({ hasText: "To be removed" });
  await row.getByRole("button", { name: "Actions for To be removed" }).click();
  await alice.page.getByRole("menuitem", { name: "Delete" }).click();
  const confirm = alice.page.getByRole("alertdialog");
  await expect(confirm).toContainText("This cannot be undone");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Actions for To be removed" }).click();
  await alice.page.getByRole("menuitem", { name: "Delete" }).click();
  await alice.page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(myDocs(alice.page).getByRole("link", { name: "To be removed" })).toHaveCount(0);
  await alice.page.goto(`/documents/${id}`);
  await expect(alice.page.getByRole("heading", { name: "Document not found" })).toBeVisible();

  await alice.context.close();
  await bob.context.close();
});

test("API: shared user cannot re-share; stranger gets 404; stale version gets 409", async ({ browser }) => {
  // Same rules as the unit tests, but through the real server, Admin SDK and Firestore.
  const tokenFor = async (who: Who) => {
    const page = (await newSession(browser, who)).page;
    return page.evaluate(async () => {
      const req = indexedDB.open("firebaseLocalStorageDb");
      const db: IDBDatabase = await new Promise((res, rej) => {
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
      const all: { value: { stsTokenManager: { accessToken: string } } }[] = await new Promise((res, rej) => {
        const r = db.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAll();
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      return all[0].value.stsTokenManager.accessToken;
    });
  };
  const [alice, bob, carol] = [await tokenFor("Alice"), await tokenFor("Bob"), await tokenFor("Carol")];
  const ctx = await browser.newContext();
  const api = ctx.request;
  const h = (t: string) => ({ Authorization: `Bearer ${t}` });

  const created = await api.post("/api/documents", { headers: h(alice), data: { title: "API doc" } });
  expect(created.status()).toBe(201);
  const doc = await created.json();
  expect((await api.post(`/api/documents/${doc.id}/shares`, { headers: h(alice), data: { email: EMAIL.Bob } })).status()).toBe(201);

  const bobEdit = await api.patch(`/api/documents/${doc.id}`, { headers: h(bob), data: { version: 1, title: "Bob edit" } });
  expect(bobEdit.status()).toBe(200);
  const reshare = await api.post(`/api/documents/${doc.id}/shares`, { headers: h(bob), data: { email: EMAIL.Carol } });
  expect(reshare.status()).toBe(403);
  expect((await reshare.json()).error.code).toBe("FORBIDDEN");
  expect((await api.delete(`/api/documents/${doc.id}`, { headers: h(bob) })).status()).toBe(403);

  expect((await api.get(`/api/documents/${doc.id}`, { headers: h(carol) })).status()).toBe(404);
  expect((await api.patch(`/api/documents/${doc.id}`, { headers: h(carol), data: { version: 2, title: "x" } })).status()).toBe(404);

  const stale = await api.patch(`/api/documents/${doc.id}`, { headers: h(alice), data: { version: 1, title: "Stale" } });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).error.code).toBe("CONFLICT");
  const current = await (await api.get(`/api/documents/${doc.id}`, { headers: h(alice) })).json();
  expect(current).toMatchObject({ title: "Bob edit", version: 2 });

  expect((await api.post("/api/documents", { headers: { Authorization: "Bearer forged" }, data: {} })).status()).toBe(401);
  await ctx.close();
});

test("responsive: dashboard and editor work on a phone-sized screen", async ({ browser }) => {
  const context = await browser.newContext({ ...{ viewport: { width: 390, height: 844 } }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await signIn(page, "Alice");
  await expect(page.getByRole("button", { name: "New document" })).toBeVisible();
  await expect(myDocs(page).getByRole("link", { name: "Welcome to Ajaia Docs" })).toBeVisible();
  await myDocs(page).getByRole("link", { name: "Welcome to Ajaia Docs" }).click();
  await expect(body(page)).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await context.close();
});
