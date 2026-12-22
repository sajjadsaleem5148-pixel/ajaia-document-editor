"use client";

import { getApp, getApps, initializeApp, type FirebaseOptions } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";

/**
 * Browser Firebase is used for sign-in only. All data goes through /api/*.
 * Analytics is intentionally not initialized, and Cloud Storage is not used.
 *
 * NEXT_PUBLIC_* values must be referenced literally so Next.js can inline them.
 */
const config: FirebaseOptions = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
};

let auth: Auth | null = null;

export function getClientAuth(): Auth {
  if (!auth) {
    if (!config.apiKey || !config.projectId) {
      throw new Error(
        "Firebase client config is missing. Copy .env.example to .env.local and fill in NEXT_PUBLIC_FIREBASE_*.",
      );
    }
    const app = getApps().length ? getApp() : initializeApp(config);
    auth = getAuth(app);
    // Local end-to-end tests only: point sign-in at the Firebase Auth emulator.
    const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST;
    if (emulator) connectAuthEmulator(auth, `http://${emulator}`, { disableWarnings: true });
  }
  return auth;
}
