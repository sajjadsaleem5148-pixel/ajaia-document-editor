/** Creates carol@ajaia.test in the emulators: a user nothing is shared with. */
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

async function main() {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error("Refusing to run outside the emulators.");
  }
  initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID });
  const user = await getAuth().createUser({
    email: "carol@ajaia.test",
    password: process.env.NEXT_PUBLIC_DEMO_PASSWORD!,
    displayName: "Carol",
  });
  await getFirestore().collection("users").doc(user.uid).set({ email: "carol@ajaia.test", displayName: "Carol" });
  console.log("  created  carol@ajaia.test (stranger)");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
