import "server-only";

import type { ServerDeps } from "./context";
import { FirestoreDocumentRepository, FirestoreUserRepository } from "./documents/firestore-repository";
import { adminDb, emulatorAuth, projectId, usingEmulators } from "./firebase-admin";
import { verifyFirebaseIdToken } from "./verify-token";

export function createFirebaseDeps(): ServerDeps {
  const db = adminDb();
  const project = projectId();
  return {
    async verifyIdToken(token) {
      if (usingEmulators()) {
        const decoded = await (await emulatorAuth()).verifyIdToken(token);
        const name = typeof decoded.name === "string" && decoded.name ? decoded.name : undefined;
        return { uid: decoded.uid, email: (decoded.email ?? "").toLowerCase(), name };
      }
      return verifyFirebaseIdToken(token, project);
    },
    documents: new FirestoreDocumentRepository(db),
    users: new FirestoreUserRepository(db),
  };
}
