/**
 * Pure access-control rules. No I/O: everything here is decided from the
 * document's ownership fields and the caller's uid, so it is trivially testable.
 *
 * | Action                         | Owner | Shared editor | Anyone else |
 * |--------------------------------|-------|---------------|-------------|
 * | read, edit, rename, export     | yes   | yes           | 404         |
 * | share, revoke, delete          | yes   | 403           | 404         |
 *
 * Strangers get 404 rather than 403 so the API does not reveal that a
 * document id exists.
 */
import { forbidden, notFound } from "./errors";

export type Role = "owner" | "editor" | "none";

export type Action =
  | "read"
  | "edit"
  | "rename"
  | "export"
  | "share"
  | "revoke"
  | "delete";

export const ACTIONS: readonly Action[] = [
  "read",
  "edit",
  "rename",
  "export",
  "share",
  "revoke",
  "delete",
];

const OWNER_ONLY: ReadonlySet<Action> = new Set(["share", "revoke", "delete"]);

export interface Ownership {
  ownerId: string;
  sharedWith: readonly string[];
}

export function roleFor(doc: Ownership, uid: string): Role {
  if (doc.ownerId === uid) return "owner";
  if (doc.sharedWith.includes(uid)) return "editor";
  return "none";
}

export function can(role: Role, action: Action): boolean {
  if (role === "owner") return true;
  if (role === "editor") return !OWNER_ONLY.has(action);
  return false;
}

/** Throws a 404 for strangers and a 403 for editors attempting owner-only actions. */
export function assertCan(doc: Ownership, uid: string, action: Action): Role {
  const role = roleFor(doc, uid);
  if (role === "none") throw notFound();
  if (!can(role, action)) {
    throw forbidden("Only the document owner can do that.");
  }
  return role;
}
