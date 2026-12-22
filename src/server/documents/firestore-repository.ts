import "server-only";

import { Timestamp, type DocumentSnapshot, type Firestore } from "firebase-admin/firestore";

import type {
  DocumentRecord,
  DocumentRepository,
  NewDocument,
  UserProfile,
  UserRepository,
} from "./types";

const toDate = (v: unknown): Date => (v instanceof Timestamp ? v.toDate() : new Date(0));

function fromSnapshot(snap: DocumentSnapshot): DocumentRecord {
  const d = snap.data() ?? {};
  return {
    id: snap.id,
    title: String(d.title ?? "Untitled document"),
    content: String(d.content ?? ""),
    ownerId: String(d.ownerId ?? ""),
    ownerEmail: String(d.ownerEmail ?? ""),
    sharedWith: Array.isArray(d.sharedWith) ? d.sharedWith.map(String) : [],
    version: typeof d.version === "number" ? d.version : 1,
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

export class FirestoreDocumentRepository implements DocumentRepository {
  constructor(private readonly db: Firestore) {}

  private get col() {
    return this.db.collection("documents");
  }

  async get(id: string) {
    const snap = await this.col.doc(id).get();
    return snap.exists ? fromSnapshot(snap) : null;
  }

  async listOwnedBy(uid: string) {
    const res = await this.col.where("ownerId", "==", uid).get();
    return res.docs.map(fromSnapshot);
  }

  async listSharedWith(uid: string) {
    const res = await this.col.where("sharedWith", "array-contains", uid).get();
    return res.docs.map(fromSnapshot);
  }

  async create(doc: NewDocument) {
    const ref = this.col.doc();
    await ref.set(doc);
    return { ...doc, id: ref.id };
  }

  async update(id: string, mutate: (current: DocumentRecord) => Partial<NewDocument>) {
    const ref = this.col.doc(id);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const current = fromSnapshot(snap);
      const patch = mutate(current);
      tx.update(ref, patch);
      return { ...current, ...patch };
    });
  }

  async delete(id: string) {
    await this.col.doc(id).delete();
  }
}

export class FirestoreUserRepository implements UserRepository {
  constructor(private readonly db: Firestore) {}

  async findByEmail(email: string) {
    const res = await this.db
      .collection("users")
      .where("email", "==", email.toLowerCase())
      .limit(1)
      .get();
    const snap = res.docs[0];
    if (!snap) return null;
    return { uid: snap.id, email: String(snap.get("email")), displayName: String(snap.get("displayName") ?? "") };
  }

  async getMany(uids: readonly string[]) {
    if (uids.length === 0) return [];
    const snaps = await this.db.getAll(...uids.map((uid) => this.db.collection("users").doc(uid)));
    return snaps
      .filter((s) => s.exists)
      .map<UserProfile>((s) => ({
        uid: s.id,
        email: String(s.get("email")),
        displayName: String(s.get("displayName") ?? ""),
      }));
  }

  async upsert(user: UserProfile) {
    await this.db
      .collection("users")
      .doc(user.uid)
      .set({ email: user.email.toLowerCase(), displayName: user.displayName }, { merge: true });
  }
}
