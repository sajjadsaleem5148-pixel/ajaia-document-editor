/**
 * Throwaway demo accounts created by `npm run seed`. The password is the only
 * credential exposed to the browser, and only for these two test accounts.
 */
export const DEMO_USERS = [
  { email: "alice@ajaia.test", displayName: "Alice" },
  { email: "bob@ajaia.test", displayName: "Bob" },
] as const;

export const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD ?? "";
