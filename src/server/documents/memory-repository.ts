import type {
  DocumentRecord,
  DocumentRepository,
  NewDocument,
  UserProfile,
  UserRepository,
} from "./types";

/** In-memory repositories used by tests (and handy for local experiments). */
export class MemoryDocumentRepository implements DocumentRepository {
  private docs = new Map<string, DocumentRecord>();
  private nextId = 1;

  async get(id: string) {
    const doc = this.docs.get(id);
    return doc ? structuredClone(doc) : null;
  }

  async listOwnedBy(uid: string) {
    return [...this.docs.values()].filter((d) => d.ownerId === uid).map((d) => structuredClone(d));
  }

  async listSharedWith(uid: string) {
    return [...this.docs.values()]
      .filter((d) => d.sharedWith.includes(uid))
      .map((d) => structuredClone(d));
  }

  async create(doc: NewDocument) {
    const record: DocumentRecord = { ...structuredClone(doc), id: `doc${this.nextId++}` };
    this.docs.set(record.id, record);
    return structuredClone(record);
  }

  async update(id: string, mutate: (current: DocumentRecord) => Partial<NewDocument>) {
    const current = this.docs.get(id);
    if (!current) return null;
    const next = { ...current, ...mutate(structuredClone(current)) };
    this.docs.set(id, next);
    return structuredClone(next);
  }

  async delete(id: string) {
    this.docs.delete(id);
  }
}

export class MemoryUserRepository implements UserRepository {
  private users = new Map<string, UserProfile>();

  async findByEmail(email: string) {
    const needle = email.toLowerCase();
    return [...this.users.values()].find((u) => u.email === needle) ?? null;
  }

  async getMany(uids: readonly string[]) {
    return uids.flatMap((uid) => {
      const u = this.users.get(uid);
      return u ? [u] : [];
    });
  }

  async upsert(user: UserProfile) {
    this.users.set(user.uid, { ...user, email: user.email.toLowerCase() });
  }
}
