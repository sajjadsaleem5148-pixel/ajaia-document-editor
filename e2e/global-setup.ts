import { execFileSync } from "node:child_process";

import { E2E_ENV } from "../playwright.config";

const PROJECT = E2E_ENV.FIREBASE_PROJECT_ID;

/** Wipes both emulators, runs the real seed script, and adds a third user. */
export default async function globalSetup() {
  await fetch(`http://${E2E_ENV.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {
    method: "DELETE",
  });
  await fetch(`http://${E2E_ENV.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/accounts`, {
    method: "DELETE",
  });

  const env = { ...process.env, ...E2E_ENV };
  // Exercise the real seed twice to prove it is idempotent.
  for (let i = 0; i < 2; i++) {
    execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/seed.ts"], { env, stdio: "inherit" });
  }
  execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "e2e/add-stranger.ts"], { env, stdio: "inherit" });
}
