import http from "node:http";
import type { AddressInfo } from "node:net";
import type { AuthConfigResponse, ErrorResponse, UserProfile } from "@jobtrail/contracts";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestHarness, resetDatabase } from "./helpers.js";

describe("Neon Auth JWKS verification and auto-provisioning", () => {
  let h: Awaited<ReturnType<typeof createTestHarness>>;
  let jwksServer: http.Server;
  let neonBaseUrl: string;
  let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

  beforeAll(async () => {
    const pair = await generateKeyPair("EdDSA");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = "neon-test-key-1";
    publicJwk.alg = "EdDSA";
    publicJwk.use = "sig";

    jwksServer = http.createServer((req, res) => {
      if (req.url === "/neondb/auth/.well-known/jwks.json") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ keys: [publicJwk] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      jwksServer.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = jwksServer.address() as AddressInfo;
    neonBaseUrl = `http://127.0.0.1:${addr.port}/neondb/auth`;

    h = await createTestHarness({
      NEON_AUTH_BASE_URL: neonBaseUrl,
      NEON_AUTH_JWKS_URL: `${neonBaseUrl}/.well-known/jwks.json`,
      ALLOW_SIGNUP: "false",
    });
  });

  beforeEach(async () => {
    await resetDatabase(h.db);
    h.clock.set("2026-12-04T12:00:00Z");
    h.limiter.clear();
  });

  afterAll(async () => {
    await h.db.destroy();
    await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
  });

  async function signNeonJwt(claims: {
    sub: string;
    email: string;
    name?: string;
    emailVerified?: boolean;
    email_verified?: boolean;
    iss?: string;
    expOffsetSec?: number;
  }) {
    const nowSec = Math.floor(h.clock.now().getTime() / 1000);
    return new SignJWT({
      email: claims.email,
      name: claims.name ?? "Neon User",
      ...(claims.emailVerified !== undefined ? { emailVerified: claims.emailVerified } : {}),
      ...(claims.email_verified !== undefined ? { email_verified: claims.email_verified } : {}),
    })
      .setProtectedHeader({ alg: "EdDSA", kid: "neon-test-key-1" })
      .setSubject(claims.sub)
      .setIssuer(claims.iss ?? neonBaseUrl)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + (claims.expOffsetSec ?? 900))
      .sign(privateKey);
  }

  it("exposes neon_auth_enabled on GET /api/v1/auth/config", async () => {
    const res = await h.app.request("/api/v1/auth/config");
    expect(res.status).toBe(200);
    const body = (await res.json()) as AuthConfigResponse;
    expect(body).toEqual({
      allow_signup: false,
      neon_auth_enabled: true,
      neon_auth_url: neonBaseUrl,
    });
  });

  it("auto-provisions verified Neon user (camelCase emailVerified) on /me and isolates subsequent requests", async () => {
    const token = await signNeonJwt({
      sub: "neon_usr_001",
      email: "verified@example.com",
      name: "Mahin Khan",
      emailVerified: true,
    });

    const first = await h.app.request("/api/v1/me", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(first.status).toBe(200);
    const profile1 = (await first.json()) as UserProfile;
    expect(profile1.email).toBe("verified@example.com");
    expect(profile1.display_name).toBe("Mahin Khan");
    expect(profile1.auth_provider).toBe("neon");

    const second = await h.app.request("/api/v1/me", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(second.status).toBe(200);
    const profile2 = (await second.json()) as UserProfile;
    expect(profile2.id).toBe(profile1.id);

    // Local password login and password change are rejected for Neon-managed users.
    const loginRes = await h.app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "verified@example.com",
        password: "any-password-1234",
      }),
    });
    expect(loginRes.status).toBe(401);

    const pwChangeRes = await h.app.request("/api/v1/me/password", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        current_password: "old-password-1234",
        new_password: "new-password-1234",
      }),
    });
    expect(pwChangeRes.status).toBe(400);
  });

  it("rejects unverified Neon JWTs with 403 and does not create a user row", async () => {
    const token = await signNeonJwt({
      sub: "neon_usr_unverified",
      email: "unverified@example.com",
      emailVerified: false,
    });

    const res = await h.app.request("/api/v1/me", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(403);
    const err = (await res.json()) as ErrorResponse;
    expect(err.error.code).toBe("forbidden");

    const rows = await h.db
      .selectFrom("users")
      .select(["id"])
      .where("email", "=", "unverified@example.com")
      .execute();
    expect(rows).toHaveLength(0);
  });

  it("rejects expired or wrong-issuer Neon JWTs with 401", async () => {
    const expired = await signNeonJwt({
      sub: "neon_usr_exp",
      email: "exp@example.com",
      emailVerified: true,
      expOffsetSec: -60,
    });
    const expRes = await h.app.request("/api/v1/me", {
      headers: { authorization: `Bearer ${expired}` },
    });
    expect(expRes.status).toBe(401);

    const wrongIss = await signNeonJwt({
      sub: "neon_usr_iss",
      email: "iss@example.com",
      emailVerified: true,
      iss: "https://evil.example.com/auth",
    });
    const issRes = await h.app.request("/api/v1/me", {
      headers: { authorization: `Bearer ${wrongIss}` },
    });
    expect(issRes.status).toBe(401);
  });
});
