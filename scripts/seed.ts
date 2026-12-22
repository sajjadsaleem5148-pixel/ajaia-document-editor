/**
 * Idempotent seed: creates (or updates) the two demo users, their profiles,
 * and one sample document owned by Alice and shared with Bob.
 *
 *   npm run seed
 *
 * Reads FIREBASE_* and NEXT_PUBLIC_DEMO_PASSWORD from .env.local (or the
 * environment). Running it again resets the demo passwords and the sample
 * document's sharing, but never duplicates anything.
 */
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

import { DEMO_USERS } from "../src/lib/demo";

const SAMPLE_DOC_ID = "welcome-sample";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. Add it to .env.local (see .env.example).`);
    process.exit(1);
  }
  return value;
}

const projectId = requireEnv("FIREBASE_PROJECT_ID");
const password = requireEnv("NEXT_PUBLIC_DEMO_PASSWORD");
if (password.length < 6) {
  console.error("NEXT_PUBLIC_DEMO_PASSWORD must be at least 6 characters (Firebase requirement).");
  process.exit(1);
}

const useEmulators = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);
if (useEmulators) {
  // The Admin SDK picks up the *_EMULATOR_HOST variables; no service account needed.
  initializeApp({ projectId });
} else {
  const clientEmail = requireEnv("FIREBASE_CLIENT_EMAIL");
  const privateKey = requireEnv("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n");
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId });
}
const auth = getAuth();
const db = getFirestore();

async function upsertUser(email: string, displayName: string): Promise<UserRecord> {
  try {
    const existing = await auth.getUserByEmail(email);
    const updated = await auth.updateUser(existing.uid, { password, displayName, emailVerified: true });
    console.log(`  updated  ${email}`);
    return updated;
  } catch (error) {
    if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
    const created = await auth.createUser({ email, password, displayName, emailVerified: true });
    console.log(`  created  ${email}`);
    return created;
  }
}

const sampleContent = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Welcome to Ajaia Docs" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "This sample document is owned by " },
        { type: "text", marks: [{ type: "bold" }], text: "Alice" },
        { type: "text", text: " and shared with " },
        { type: "text", marks: [{ type: "bold" }], text: "Bob" },
        { type: "text", text: ". Both of you can " },
        { type: "text", marks: [{ type: "italic" }], text: "edit" },
        { type: "text", text: " it; only Alice can share or delete it." },
      ],
    },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Try it" }] },
    {
      type: "bulletList",
      content: [
        "Format text with the toolbar or keyboard shortcuts",
        "Watch the save indicator after you stop typing",
        "Sign in as the other user and open this document",
      ].map((text) => ({
        type: "listItem",
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      })),
    },
  ],
};

async function main() {
  console.log(`Seeding Firebase project ${projectId}${useEmulators ? " (emulators)" : ""}`);
  const [alice, bob] = await Promise.all(DEMO_USERS.map((u) => upsertUser(u.email, u.displayName)));

  await Promise.all(
    [alice, bob].map((u) =>
      db
        .collection("users")
        .doc(u.uid)
        .set({ email: u.email!.toLowerCase(), displayName: u.displayName ?? "" }, { merge: true }),
    ),
  );
  console.log("  profiles written");

  const ref = db.collection("documents").doc(SAMPLE_DOC_ID);
  const snap = await ref.get();
  if (snap.exists) {
    // Keep any edits, but make sure ownership and sharing are as documented.
    await ref.update({ ownerId: alice.uid, ownerEmail: alice.email!.toLowerCase(), sharedWith: [bob.uid] });
    console.log("  sample document already exists (sharing reset)");
  } else {
    const now = new Date();
    await ref.set({
      title: "Welcome to Ajaia Docs",
      content: JSON.stringify(sampleContent),
      ownerId: alice.uid,
      ownerEmail: alice.email!.toLowerCase(),
      sharedWith: [bob.uid],
      version: 1,
      createdAt: now,
      updatedAt: now,
    });
    console.log("  sample document created");
  }

  console.log("Done.");
}

main().catch((error) => {
  console.error("Seed failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
