import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { GET, POST } from "@/app/api/me/route";
import { setDepsForTesting } from "@/server/context";
import { MemoryDocumentRepository, MemoryUserRepository } from "@/server/documents/memory-repository";

describe("token verification on /api/me", () => {
  let users: MemoryUserRepository;
  beforeEach(() => {
    users = new MemoryUserRepository();
    setDepsForTesting({
      async verifyIdToken(token) {
        if (token === "good-token") return { uid: "u1", email: "alice@ajaia.test" };
        if (token === "named-token") return { uid: "u2", email: "bob@ajaia.test", name: "Bob Builder" };
        throw new Error("invalid token");
      },
      documents: new MemoryDocumentRepository(),
      users,
    });
  });
  afterEach(() => setDepsForTesting(null));

  it("rejects requests without a bearer token with 401", async () => {
    const res = await GET(new Request("http://test/api/me"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: { code: "UNAUTHENTICATED", message: expect.any(String) },
    });
  });

  it("rejects an invalid token with 401", async () => {
    const res = await GET(new Request("http://test/api/me", { headers: { Authorization: "Bearer nope" } }));
    expect(res.status).toBe(401);
  });

  it("returns the verified caller for a valid token", async () => {
    const res = await GET(new Request("http://test/api/me", { headers: { Authorization: "Bearer good-token" } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ uid: "u1", email: "alice@ajaia.test" });
  });

  it("POST records the caller's profile so others can share with them", async () => {
    const res = await POST(new Request("http://test/api/me", { method: "POST", headers: { Authorization: "Bearer good-token" } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ uid: "u1", email: "alice@ajaia.test", displayName: "alice" });
    expect(await users.findByEmail("ALICE@ajaia.test")).toMatchObject({ uid: "u1", displayName: "alice" });
  });

  it("POST uses the token's name claim when present", async () => {
    const res = await POST(new Request("http://test/api/me", { method: "POST", headers: { Authorization: "Bearer named-token" } }));
    expect(await res.json()).toMatchObject({ uid: "u2", displayName: "Bob Builder" });
  });

  it("POST without a token is rejected with 401", async () => {
    const res = await POST(new Request("http://test/api/me", { method: "POST" }));
    expect(res.status).toBe(401);
  });
});
