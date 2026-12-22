import { setDepsForTesting } from "@/server/context";
import { MemoryDocumentRepository, MemoryUserRepository } from "@/server/documents/memory-repository";

export const ALICE = { uid: "alice", email: "alice@ajaia.test", displayName: "Alice" };
export const BOB = { uid: "bob", email: "bob@ajaia.test", displayName: "Bob" };
export const CAROL = { uid: "carol", email: "carol@ajaia.test", displayName: "Carol" };

/**
 * Wires the route handlers to in-memory repositories. A bearer token of
 * "token-<uid>" authenticates as that user; anything else is rejected.
 */
export async function setupTestDeps() {
  const documents = new MemoryDocumentRepository();
  const users = new MemoryUserRepository();
  for (const u of [ALICE, BOB, CAROL]) await users.upsert(u);
  const byUid = new Map([ALICE, BOB, CAROL].map((u) => [u.uid, u]));

  setDepsForTesting({
    async verifyIdToken(token) {
      const user = byUid.get(token.replace(/^token-/, ""));
      if (!token.startsWith("token-") || !user) throw new Error("bad token");
      return { uid: user.uid, email: user.email };
    },
    documents,
    users,
  });
  return { documents, users };
}

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;

/** Calls a route handler as `user`, the way Next.js would. */
export async function call(
  handler: unknown,
  user: { uid: string } | null,
  options: { method?: string; body?: unknown; params?: Record<string, string>; form?: FormData } = {},
) {
  const headers = new Headers();
  if (user) headers.set("Authorization", `Bearer token-${user.uid}`);
  let body: BodyInit | undefined;
  if (options.form) body = options.form;
  else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  }
  const req = new Request("http://test.local/api", { method: options.method ?? "GET", headers, body });
  const res = await (handler as Handler)(req, {
    params: Promise.resolve(options.params ?? {}) as Promise<never>,
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

export const paragraphDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
