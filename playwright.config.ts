import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests: a real browser against the real app, backed by the
 * Firebase Auth and Firestore emulators (project "demo-ajaia": the demo-
 * prefix guarantees no real Firebase resources are touched).
 *
 *   npm run test:e2e        (needs Java 25+ on PATH for the Firestore emulator)
 */
const PROJECT = "demo-ajaia";
const PORT = 3100;

export const E2E_ENV = {
  FIREBASE_PROJECT_ID: PROJECT,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT,
  NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:000000000000:web:0000000000000000",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  NEXT_PUBLIC_DEMO_PASSWORD: "e2e-demo-password",
  // Never let real service-account values leak into the e2e run.
  FIREBASE_CLIENT_EMAIL: "",
  FIREBASE_PRIVATE_KEY: "",
};

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `npx --yes firebase-tools@latest emulators:start --only auth,firestore --project ${PROJECT}`,
      url: "http://127.0.0.1:8080",
      reuseExistingServer: true,
      timeout: 180_000,
      stdout: "ignore",
    },
    {
      command: `npx next dev -p ${PORT}`,
      url: `http://localhost:${PORT}/login`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: E2E_ENV,
    },
  ],
});
