import type { Actor, DocumentRepository, UserRepository } from "./documents/types";

/**
 * Everything the route handlers need from the outside world. Production wires
 * Firebase in lazily; tests call setDepsForTesting() with in-memory fakes so
 * they never need real credentials.
 */
export interface ServerDeps {
  /** Verifies a Firebase ID token and returns the caller, or throws. */
  verifyIdToken(token: string): Promise<Actor>;
  documents: DocumentRepository;
  users: UserRepository;
}

let override: ServerDeps | null = null;
let production: ServerDeps | null = null;

export function setDepsForTesting(deps: ServerDeps | null) {
  override = deps;
}

export async function getDeps(): Promise<ServerDeps> {
  if (override) return override;
  if (!production) {
    // Imported dynamically so firebase-admin is only loaded when actually used.
    const { createFirebaseDeps } = await import("./firebase-deps");
    production = createFirebaseDeps();
  }
  return production;
}
