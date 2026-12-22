import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { beforeAll, describe, expect, it } from "vitest";

import { verifyFirebaseIdToken } from "@/server/verify-token";

const PROJECT = "ajaia-test";
let keys: ReturnType<typeof createLocalJWKSet>;
let sign: (claims: JWTPayload, opts?: { kid?: string; exp?: string; key?: CryptoKey }) => Promise<string>;
let otherKey: CryptoKey;

beforeAll(async () => {
  const good = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  otherKey = other.privateKey;
  const jwk = { ...(await exportJWK(good.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  keys = createLocalJWKSet({ keys: [jwk] });
  sign = (claims, opts = {}) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: opts.kid ?? "k1" })
      .setIssuedAt()
      .setExpirationTime(opts.exp ?? "1h")
      .sign(opts.key ?? good.privateKey);
});

const valid = () => ({
  iss: `https://securetoken.google.com/${PROJECT}`,
  aud: PROJECT,
  sub: "uid-123",
  auth_time: Math.floor(Date.now() / 1000) - 60,
  email: "Alice@Ajaia.test",
});

describe("verifyFirebaseIdToken", () => {
  it("accepts a valid token and returns uid and lowercase email", async () => {
    const actor = await verifyFirebaseIdToken(await sign(valid()), PROJECT, keys);
    expect(actor).toEqual({ uid: "uid-123", email: "alice@ajaia.test" });
  });

  it("rejects a token for another project", async () => {
    await expect(verifyFirebaseIdToken(await sign({ ...valid(), aud: "other" }), PROJECT, keys)).rejects.toThrow();
    await expect(
      verifyFirebaseIdToken(await sign({ ...valid(), iss: "https://securetoken.google.com/other" }), PROJECT, keys),
    ).rejects.toThrow();
  });

  it("rejects a token signed with an unknown key", async () => {
    await expect(verifyFirebaseIdToken(await sign(valid(), { key: otherKey }), PROJECT, keys)).rejects.toThrow();
  });

  it("rejects an expired token", async () => {
    await expect(verifyFirebaseIdToken(await sign(valid(), { exp: "-1h" }), PROJECT, keys)).rejects.toThrow();
  });

  it("rejects a missing subject or a future auth_time", async () => {
    const noSub: Record<string, unknown> = valid();
    delete noSub.sub;
    await expect(verifyFirebaseIdToken(await sign(noSub), PROJECT, keys)).rejects.toThrow();
    await expect(
      verifyFirebaseIdToken(await sign({ ...valid(), auth_time: Math.floor(Date.now() / 1000) + 3600 }), PROJECT, keys),
    ).rejects.toThrow(/auth_time/);
  });

  it("rejects garbage", async () => {
    await expect(verifyFirebaseIdToken("not-a-jwt", PROJECT, keys)).rejects.toThrow();
  });
});
