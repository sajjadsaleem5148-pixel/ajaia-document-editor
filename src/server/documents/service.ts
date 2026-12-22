/**
 * Document service: business rules and permission checks. It knows nothing
 * about HTTP (route handlers) or Firestore (repositories).
 */
import { EMPTY_DOC, isValidDocJson } from "@/lib/editor/extensions";

import { AppError, badRequest, conflict, notFound } from "../errors";
import { assertCan, roleFor, type Role } from "../permissions";
import { MAX_CONTENT_CHARS, type CreateDocumentInput, type UpdateDocumentInput } from "../schemas";
import type { Actor, DocumentRecord, DocumentRepository, UserRepository } from "./types";

export interface Deps {
  documents: DocumentRepository;
  users: UserRepository;
}

export interface DocumentSummary {
  id: string;
  title: string;
  ownerEmail: string;
  role: Role;
  updatedAt: string;
}

export interface Collaborator {
  uid: string;
  email: string;
  displayName: string;
}

export interface DocumentDetail extends DocumentSummary {
  content: unknown;
  version: number;
  createdAt: string;
  /** Only populated for the owner, who is the one who can manage sharing. */
  sharedWith: Collaborator[];
}

const DEFAULT_TITLE = "Untitled document";

/**
 * Records the signed-in user's profile (email, display name) so others can
 * share documents with them by email. Called by the client after sign-in.
 */
export async function ensureProfile(deps: Deps, actor: Actor): Promise<Collaborator> {
  if (!actor.email) throw badRequest("This account has no email address.");
  const displayName = (actor.name ?? actor.email.split("@")[0]).slice(0, 100);
  const profile = { uid: actor.uid, email: actor.email.toLowerCase(), displayName };
  await deps.users.upsert(profile);
  return profile;
}

function summary(doc: DocumentRecord, uid: string): DocumentSummary {
  return {
    id: doc.id,
    title: doc.title,
    ownerEmail: doc.ownerEmail,
    role: roleFor(doc, uid),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function parseContent(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return EMPTY_DOC;
  }
}

/** Validates content against the editor schema and serializes it for storage. */
export function serializeContent(content: unknown): string {
  if (!isValidDocJson(content)) {
    throw new AppError("VALIDATION_ERROR", "Document content is not valid for this editor.");
  }
  const raw = JSON.stringify(content);
  if (raw.length > MAX_CONTENT_CHARS) {
    throw new AppError(
      "PAYLOAD_TOO_LARGE",
      "This document is too large to save. Try splitting it into smaller documents.",
    );
  }
  return raw;
}

async function detail(deps: Deps, doc: DocumentRecord, uid: string): Promise<DocumentDetail> {
  const role = roleFor(doc, uid);
  const sharedWith =
    role === "owner"
      ? (await deps.users.getMany(doc.sharedWith)).map((u) => ({
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
        }))
      : [];
  return {
    ...summary(doc, uid),
    content: parseContent(doc.content),
    version: doc.version,
    createdAt: doc.createdAt.toISOString(),
    sharedWith,
  };
}

async function load(deps: Deps, id: string): Promise<DocumentRecord> {
  const doc = await deps.documents.get(id);
  if (!doc) throw notFound();
  return doc;
}

const byUpdatedDesc = (a: DocumentRecord, b: DocumentRecord) =>
  b.updatedAt.getTime() - a.updatedAt.getTime();

export async function listDocuments(deps: Deps, actor: Actor) {
  const [owned, shared] = await Promise.all([
    deps.documents.listOwnedBy(actor.uid),
    deps.documents.listSharedWith(actor.uid),
  ]);
  // Small data set: sorting in memory avoids composite Firestore indexes.
  return {
    owned: owned.sort(byUpdatedDesc).map((d) => summary(d, actor.uid)),
    shared: shared.sort(byUpdatedDesc).map((d) => summary(d, actor.uid)),
  };
}

export async function createDocument(deps: Deps, actor: Actor, input: CreateDocumentInput) {
  const now = new Date();
  const doc = await deps.documents.create({
    title: input.title ?? DEFAULT_TITLE,
    content: serializeContent(input.content ?? EMPTY_DOC),
    ownerId: actor.uid,
    ownerEmail: actor.email,
    sharedWith: [],
    version: 1,
    createdAt: now,
    updatedAt: now,
  });
  return detail(deps, doc, actor.uid);
}

export async function getDocument(deps: Deps, actor: Actor, id: string) {
  const doc = await load(deps, id);
  assertCan(doc, actor.uid, "read");
  return detail(deps, doc, actor.uid);
}

/**
 * Optimistic concurrency: the client sends the version it last saw. The check
 * and the write happen in one transaction, so a stale write is rejected with
 * 409 instead of silently overwriting someone else's changes.
 */
export async function updateDocument(
  deps: Deps,
  actor: Actor,
  id: string,
  input: UpdateDocumentInput,
) {
  const content = input.content === undefined ? undefined : serializeContent(input.content);
  const updated = await deps.documents.update(id, (current) => {
    assertCan(current, actor.uid, content !== undefined ? "edit" : "rename");
    if (current.version !== input.version) {
      throw conflict("This document was changed by someone else. Reload to get the latest version.");
    }
    return {
      ...(input.title !== undefined && { title: input.title }),
      ...(content !== undefined && { content }),
      version: current.version + 1,
      updatedAt: new Date(),
    };
  });
  if (!updated) throw notFound();
  return detail(deps, updated, actor.uid);
}

export async function deleteDocument(deps: Deps, actor: Actor, id: string) {
  const doc = await load(deps, id);
  assertCan(doc, actor.uid, "delete");
  await deps.documents.delete(id);
}

export async function shareDocument(deps: Deps, actor: Actor, id: string, email: string) {
  const doc = await load(deps, id);
  assertCan(doc, actor.uid, "share");

  const target = email.toLowerCase();
  if (target === actor.email || target === doc.ownerEmail) {
    throw badRequest("You own this document, so you can't share it with yourself.");
  }
  const user = await deps.users.findByEmail(target);
  if (!user) {
    throw new AppError(
      "USER_NOT_FOUND",
      `No account found for ${target}. They need an account before you can share with them.`,
    );
  }

  const updated = await deps.documents.update(id, (current) => {
    assertCan(current, actor.uid, "share");
    if (current.sharedWith.includes(user.uid)) {
      throw conflict(`This document is already shared with ${target}.`);
    }
    return { sharedWith: [...current.sharedWith, user.uid] };
  });
  if (!updated) throw notFound();
  return detail(deps, updated, actor.uid);
}

export async function revokeShare(deps: Deps, actor: Actor, id: string, uid: string) {
  const updated = await deps.documents.update(id, (current) => {
    assertCan(current, actor.uid, "revoke");
    if (!current.sharedWith.includes(uid)) {
      throw new AppError("NOT_FOUND", "This document is not shared with that person.");
    }
    return { sharedWith: current.sharedWith.filter((s) => s !== uid) };
  });
  if (!updated) throw notFound();
  return detail(deps, updated, actor.uid);
}
