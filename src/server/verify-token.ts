import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

import type { Actor } from "./documents/types";

/**
 * Verifies a Firebase Auth ID token as documented by Firebase for third-party
 * JWT libraries (https://firebase.google.com/docs/auth/admin/verify-id-tokens):
 * RS256 signature from Google's securetoken keys, issuer and audience bound to
 * the project, non-empty subject (the uid), auth_time in the past; jose checks
 * exp/iat.
 *
 * Used instead of firebase-admin/auth in production because that module's
 * jwks-rsa dependency require()s the ESM-only `jose` and fails to load in the
 * Vercel runtime (ERR_REQUIRE_ESM).
 */
const GOOGLE_KEYS = new URL(
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
);

let remoteKeys: JWTVerifyGetKey | null = null;
const googleKeys = () => (remoteKeys ??= createRemoteJWKSet(GOOGLE_KEYS));

export async function verifyFirebaseIdToken(
  token: string,
  projectId: string,
  keys: JWTVerifyGetKey = googleKeys(),
): Promise<Actor> {
  const { payload } = await jwtVerify(token, keys, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    algorithms: ["RS256"],
    clockTolerance: 5,
  });
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error("Token has no valid subject.");
  }
  const authTime = payload.auth_time;
  if (typeof authTime !== "number" || authTime > Date.now() / 1000 + 5) {
    throw new Error("Token has an invalid auth_time.");
  }
  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
  const name = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : undefined;
  return { uid: payload.sub, email, name };
}
