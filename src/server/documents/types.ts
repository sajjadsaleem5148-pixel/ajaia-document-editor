/** Stored shape of documents/{id}. `content` is Tiptap JSON serialized as a string. */
export interface DocumentRecord {
  id: string;
  title: string;
  content: string;
  ownerId: string;
  ownerEmail: string;
  sharedWith: string[];
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Stored shape of users/{uid}. */
export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
}

export type NewDocument = Omit<DocumentRecord, "id">;

/**
 * Persistence boundary. The Firestore implementation lives in
 * firestore-repository.ts; tests use the in-memory one.
 */
export interface DocumentRepository {
  get(id: string): Promise<DocumentRecord | null>;
  listOwnedBy(uid: string): Promise<DocumentRecord[]>;
  listSharedWith(uid: string): Promise<DocumentRecord[]>;
  create(doc: NewDocument): Promise<DocumentRecord>;
  /**
   * Reads the current record and writes the patch returned by `mutate`
   * atomically (a Firestore transaction). `mutate` may throw to abort.
   * Resolves to null when the document does not exist.
   */
  update(
    id: string,
    mutate: (current: DocumentRecord) => Partial<NewDocument>,
  ): Promise<DocumentRecord | null>;
  delete(id: string): Promise<void>;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserProfile | null>;
  getMany(uids: readonly string[]): Promise<UserProfile[]>;
  upsert(user: UserProfile): Promise<void>;
}

export interface Actor {
  uid: string;
  email: string;
  /** Display name from the token's `name` claim, when the account has one. */
  name?: string;
}
