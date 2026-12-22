import "server-only";

import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

import { AppError } from "./errors";

/** True when both Firebase emulators are configured (local end-to-end tests only). */
export const usingEmulators = () =>
  Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);

export function projectId(): string {
  const id = process.env.FIREBASE_PROJECT_ID;
  if (!id) {
    throw new AppError("NOT_CONFIGURED", "The server is not configured yet (FIREBASE_PROJECT_ID is missing).");
  }
  return id;
}

/**
 * Lazily initialized so that importing this module (e.g. during `next build`
 * or in tests) never requires credentials.
 */
function adminApp(): App {
  if (getApps().length) return getApp();

  // Local end-to-end tests: the Admin SDK talks to the emulators (it reads
  // FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST itself) and needs
  // no service account. Both variables must be set, so a half-configured
  // environment cannot silently mix real and emulated services.
  if (usingEmulators()) {
    return initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID ?? "demo-ajaia" });
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  // Vercel and .env files usually store the key with literal "\n" sequences.
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!clientEmail || !privateKey) {
    console.error("Firebase Admin credentials are missing. Set FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY.");
    throw new AppError(
      "NOT_CONFIGURED",
      "The server is not configured yet (Firebase Admin credentials are missing). Please contact the administrator.",
    );
  }

  const id = projectId();
  return initializeApp({ credential: cert({ projectId: id, clientEmail, privateKey }), projectId: id });
}

export const adminDb = () => getFirestore(adminApp());

/**
 * firebase-admin/auth is only loaded for the emulators (whose tokens are
 * unsigned). Production verifies tokens with verify-token.ts instead.
 */
export async function emulatorAuth() {
  const { getAuth } = await import("firebase-admin/auth");
  return getAuth(adminApp());
}
