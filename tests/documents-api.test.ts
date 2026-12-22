import { afterEach, beforeEach, describe, expect, it } from "vitest";

import * as docRoute from "@/app/api/documents/[id]/route";
import * as shareRoute from "@/app/api/documents/[id]/shares/route";
import * as revokeRoute from "@/app/api/documents/[id]/shares/[uid]/route";
import * as listRoute from "@/app/api/documents/route";
import { setDepsForTesting } from "@/server/context";

import { ALICE, BOB, CAROL, call, paragraphDoc, setupTestDeps } from "./helpers";

/** Alice creates a document and shares it with Bob. Carol is a stranger. */
async function sharedDoc() {
  const created = await call(listRoute.POST, ALICE, { method: "POST", body: { title: "Plan" } });
  expect(created.status).toBe(201);
  const id = created.json.id as string;
  const shared = await call(shareRoute.POST, ALICE, {
    method: "POST",
    params: { id },
    body: { email: BOB.email },
  });
  expect(shared.status).toBe(201);
  return id;
}

beforeEach(async () => {
  await setupTestDeps();
});
afterEach(() => setDepsForTesting(null));

describe("authentication", () => {
  it("rejects calls without a token", async () => {
    const res = await call(listRoute.GET, null);
    expect(res.status).toBe(401);
    expect(res.json.error.code).toBe("UNAUTHENTICATED");
  });
});

describe("create and list", () => {
  it("creates an empty untitled document at version 1", async () => {
    const res = await call(listRoute.POST, ALICE, { method: "POST", body: {} });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ title: "Untitled document", version: 1, role: "owner" });
    expect(res.json.content.type).toBe("doc");
  });

  it("lists owned and shared documents separately", async () => {
    await sharedDoc();
    const alice = await call(listRoute.GET, ALICE);
    const bob = await call(listRoute.GET, BOB);
    const carol = await call(listRoute.GET, CAROL);
    expect(alice.json.owned).toHaveLength(1);
    expect(alice.json.shared).toHaveLength(0);
    expect(bob.json.owned).toHaveLength(0);
    expect(bob.json.shared).toEqual([expect.objectContaining({ title: "Plan", ownerEmail: ALICE.email, role: "editor" })]);
    expect(carol.json).toEqual({ owned: [], shared: [] });
  });

  it("sorts by last update, newest first", async () => {
    const a = await call(listRoute.POST, ALICE, { method: "POST", body: { title: "First" } });
    await call(listRoute.POST, ALICE, { method: "POST", body: { title: "Second" } });
    await new Promise((r) => setTimeout(r, 5));
    await call(docRoute.PATCH, ALICE, { method: "PATCH", params: { id: a.json.id }, body: { version: 1, title: "First, edited" } });
    const list = await call(listRoute.GET, ALICE);
    expect(list.json.owned.map((d: { title: string }) => d.title)).toEqual(["First, edited", "Second"]);
  });
});

describe("validation", () => {
  it("rejects malformed JSON with 400", async () => {
    const res = await call(listRoute.POST, ALICE, { method: "POST", body: "{nope" });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("BAD_REQUEST");
  });

  it("rejects unknown fields and empty titles", async () => {
    expect((await call(listRoute.POST, ALICE, { method: "POST", body: { ownerId: "x" } })).status).toBe(400);
    expect((await call(listRoute.POST, ALICE, { method: "POST", body: { title: "   " } })).status).toBe(400);
  });

  it("rejects content that does not fit the editor schema", async () => {
    const res = await call(listRoute.POST, ALICE, {
      method: "POST",
      body: { content: { type: "doc", content: [{ type: "script", text: "alert(1)" }] } },
    });
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("VALIDATION_ERROR");
  });

  it("requires a version on PATCH", async () => {
    const id = await sharedDoc();
    const res = await call(docRoute.PATCH, ALICE, { method: "PATCH", params: { id }, body: { title: "x" } });
    expect(res.status).toBe(400);
  });
});

describe("shared editor", () => {
  it("can read and edit", async () => {
    const id = await sharedDoc();
    const read = await call(docRoute.GET, BOB, { params: { id } });
    expect(read.status).toBe(200);
    expect(read.json.role).toBe("editor");
    expect(read.json.sharedWith).toEqual([]); // collaborator list is owner-only

    const edit = await call(docRoute.PATCH, BOB, {
      method: "PATCH",
      params: { id },
      body: { version: read.json.version, title: "Bob's title", content: paragraphDoc("Edited by Bob") },
    });
    expect(edit.status).toBe(200);
    expect(edit.json.version).toBe(read.json.version + 1);

    const reread = await call(docRoute.GET, ALICE, { params: { id } });
    expect(reread.json.title).toBe("Bob's title");
    expect(reread.json.content).toEqual(paragraphDoc("Edited by Bob"));
  });

  it("cannot re-share, revoke or delete (403)", async () => {
    const id = await sharedDoc();
    const share = await call(shareRoute.POST, BOB, { method: "POST", params: { id }, body: { email: CAROL.email } });
    expect(share.status).toBe(403);
    expect(share.json.error.code).toBe("FORBIDDEN");
    expect((await call(revokeRoute.DELETE, BOB, { method: "DELETE", params: { id, uid: BOB.uid } })).status).toBe(403);
    expect((await call(docRoute.DELETE, BOB, { method: "DELETE", params: { id } })).status).toBe(403);
  });
});

describe("stranger", () => {
  it("gets 404 for every action", async () => {
    const id = await sharedDoc();
    const results = await Promise.all([
      call(docRoute.GET, CAROL, { params: { id } }),
      call(docRoute.PATCH, CAROL, { method: "PATCH", params: { id }, body: { version: 1, title: "x" } }),
      call(docRoute.DELETE, CAROL, { method: "DELETE", params: { id } }),
      call(shareRoute.POST, CAROL, { method: "POST", params: { id }, body: { email: CAROL.email } }),
      call(revokeRoute.DELETE, CAROL, { method: "DELETE", params: { id, uid: BOB.uid } }),
    ]);
    for (const r of results) {
      expect(r.status).toBe(404);
      expect(r.json.error.code).toBe("NOT_FOUND");
    }
  });

  it("gets the same 404 as for a document that does not exist", async () => {
    const res = await call(docRoute.GET, CAROL, { params: { id: "does-not-exist" } });
    expect(res.status).toBe(404);
  });
});

describe("optimistic concurrency", () => {
  it("returns 409 for a stale version and keeps the newer content", async () => {
    const id = await sharedDoc();
    const first = await call(docRoute.PATCH, ALICE, {
      method: "PATCH",
      params: { id },
      body: { version: 1, content: paragraphDoc("Alice wins") },
    });
    expect(first.status).toBe(200);

    const stale = await call(docRoute.PATCH, BOB, {
      method: "PATCH",
      params: { id },
      body: { version: 1, content: paragraphDoc("Bob overwrites") },
    });
    expect(stale.status).toBe(409);
    expect(stale.json.error.code).toBe("CONFLICT");

    const current = await call(docRoute.GET, BOB, { params: { id } });
    expect(current.json.content).toEqual(paragraphDoc("Alice wins"));
    expect(current.json.version).toBe(2);
  });
});

describe("sharing rules", () => {
  it("rejects unknown emails with a clear message", async () => {
    const id = await sharedDoc();
    const res = await call(shareRoute.POST, ALICE, { method: "POST", params: { id }, body: { email: "nobody@ajaia.test" } });
    expect(res.status).toBe(404);
    expect(res.json.error.code).toBe("USER_NOT_FOUND");
    expect(res.json.error.message).toContain("nobody@ajaia.test");
  });

  it("rejects sharing with yourself", async () => {
    const id = await sharedDoc();
    const res = await call(shareRoute.POST, ALICE, { method: "POST", params: { id }, body: { email: "ALICE@ajaia.test" } });
    expect(res.status).toBe(400);
    expect(res.json.error.message).toMatch(/yourself/);
  });

  it("rejects duplicate shares with 409", async () => {
    const id = await sharedDoc();
    const res = await call(shareRoute.POST, ALICE, { method: "POST", params: { id }, body: { email: BOB.email } });
    expect(res.status).toBe(409);
    expect(res.json.error.message).toMatch(/already shared/);
  });

  it("rejects invalid emails with 400", async () => {
    const id = await sharedDoc();
    const res = await call(shareRoute.POST, ALICE, { method: "POST", params: { id }, body: { email: "not-an-email" } });
    expect(res.status).toBe(400);
  });

  it("owner sees collaborators and can revoke; revoked user then gets 404", async () => {
    const id = await sharedDoc();
    const read = await call(docRoute.GET, ALICE, { params: { id } });
    expect(read.json.sharedWith).toEqual([{ uid: BOB.uid, email: BOB.email, displayName: "Bob" }]);

    const revoke = await call(revokeRoute.DELETE, ALICE, { method: "DELETE", params: { id, uid: BOB.uid } });
    expect(revoke.status).toBe(200);
    expect(revoke.json.sharedWith).toEqual([]);
    expect((await call(docRoute.GET, BOB, { params: { id } })).status).toBe(404);
  });

  it("revoking someone who has no access returns 404", async () => {
    const id = await sharedDoc();
    const res = await call(revokeRoute.DELETE, ALICE, { method: "DELETE", params: { id, uid: CAROL.uid } });
    expect(res.status).toBe(404);
  });
});

describe("delete", () => {
  it("owner can delete; the document is then gone for everyone", async () => {
    const id = await sharedDoc();
    expect((await call(docRoute.DELETE, ALICE, { method: "DELETE", params: { id } })).status).toBe(204);
    expect((await call(docRoute.GET, ALICE, { params: { id } })).status).toBe(404);
    expect((await call(docRoute.GET, BOB, { params: { id } })).status).toBe(404);
  });
});
