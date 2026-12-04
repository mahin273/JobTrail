import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ErrorResponse } from "@jobtrail/contracts";
import { signAccessJwt, verifyAccessJwt } from "../src/modules/auth/jwt.js";
import {
  createAndLoginUser,
  createTestHarness,
  extractCookie,
  makeTestEnv,
  resetDatabase,
} from "./helpers.js";

describe("Authentication, tokens, and user account", () => {
  let h: Awaited<ReturnType<typeof createTestHarness>>;

  beforeAll(async () => {
    h = await createTestHarness();
  });

  beforeEach(async () => {
    await resetDatabase(h.db);
    h.clock.set("2026-12-04T09:00:00Z");
    h.limiter.clear();
  });

  afterAll(async () => {
    await h.db.destroy();
  });

  it("rejects signup when ALLOW_SIGNUP=false", async () => {
    const lockedHarness = await createTestHarness({ ALLOW_SIGNUP: "false" });
    try {
      const res = await lockedHarness.app.request("/api/v1/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "blocked@example.com",
          password: "very-secure-password-123",
        }),
      });
      expect(res.status).toBe(403);
      const body = (await res.json()) as ErrorResponse;
      expect(body.error.code).toBe("signup_disabled");
    } finally {
      await lockedHarness.db.destroy();
    }
  });

  it("rejects unknown JSON fields with 400 validation_failed", async () => {
    const res = await h.app.request("/api/v1/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "strict@example.com",
        password: "very-secure-password-123",
        extra_field: "nope",
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as ErrorResponse;
    expect(body.error.code).toBe("validation_failed");
  });

  it("rejects breached passwords on registration", async () => {
    const res = await h.app.request("/api/v1/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "weak@example.com",
        password: "password1234",
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as ErrorResponse;
    expect(body.error.fields?.password).toBeTruthy();
  });

  it("returns generic unauthorized error on wrong password or unknown email", async () => {
    await createAndLoginUser(h.app, "alice@example.com", "strong-alice-pass-99");

    const badPass = await h.app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.1" },
      body: JSON.stringify({ email: "alice@example.com", password: "wrong-password" }),
    });
    expect(badPass.status).toBe(401);
    const badPassBody = (await badPass.json()) as ErrorResponse;

    const unknownUser = await h.app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.2" },
      body: JSON.stringify({ email: "nobody@example.com", password: "wrong-password" }),
    });
    expect(unknownUser.status).toBe(401);
    const unknownBody = (await unknownUser.json()) as ErrorResponse;

    expect(badPassBody.error.message).toBe(unknownBody.error.message);
  });

  it("rate limits login after 5 failed attempts per IP+email and locks account after 10 failures", async () => {
    await createAndLoginUser(h.app, "target@example.com", "strong-target-pass-99");

    // 5 attempts from IP 10.0.0.10 -> 6th returns 429
    for (let i = 0; i < 5; i++) {
      const r = await h.app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.10" },
        body: JSON.stringify({ email: "target@example.com", password: "wrong-password" }),
      });
      expect(r.status).toBe(401);
    }
    const throttled = await h.app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.10" },
      body: JSON.stringify({ email: "target@example.com", password: "wrong-password" }),
    });
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get("Retry-After")).toBeTruthy();

    // 5 more attempts from a different IP trigger the 10-failure DB lockout
    for (let i = 0; i < 5; i++) {
      const r = await h.app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.11" },
        body: JSON.stringify({ email: "target@example.com", password: "wrong-password" }),
      });
      expect(r.status).toBe(401);
    }

    // Even with the RIGHT password from a fresh IP, account is now locked for 15 min
    const lockedRes = await h.app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.12" },
      body: JSON.stringify({ email: "target@example.com", password: "strong-target-pass-99" }),
    });
    expect(lockedRes.status).toBe(429);

    // Advance clock past 15 min lock -> login succeeds
    h.clock.advanceMs(16 * 60 * 1000);
    const unlockedRes = await h.app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.13" },
      body: JSON.stringify({ email: "target@example.com", password: "strong-target-pass-99" }),
    });
    expect(unlockedRes.status).toBe(200);
  });

  it("rotates refresh tokens and revokes entire family on replay", async () => {
    const session = await createAndLoginUser(h.app, "rotate@example.com");
    const token1 = session.refreshCookie!;
    expect(token1).toBeTruthy();

    // Refresh without CSRF header fails with 403
    const noCsrf = await h.app.request("/api/v1/auth/refresh", {
      method: "POST",
      headers: { cookie: `jt_refresh=${token1}` },
    });
    expect(noCsrf.status).toBe(403);

    // Valid refresh rotates token1 -> token2
    const refresh1 = await h.app.request("/api/v1/auth/refresh", {
      method: "POST",
      headers: {
        cookie: `jt_refresh=${token1}`,
        "X-Requested-With": "jobtrail",
      },
    });
    expect(refresh1.status).toBe(200);
    const token2 = extractCookie(refresh1, "jt_refresh")!;
    expect(token2).toBeTruthy();
    expect(token2).not.toBe(token1);

    // Replay of token1 -> 401 and revokes token2's family
    const replay = await h.app.request("/api/v1/auth/refresh", {
      method: "POST",
      headers: {
        cookie: `jt_refresh=${token1}`,
        "X-Requested-With": "jobtrail",
      },
    });
    expect(replay.status).toBe(401);

    // Now token2 is also revoked!
    const useToken2 = await h.app.request("/api/v1/auth/refresh", {
      method: "POST",
      headers: {
        cookie: `jt_refresh=${token2}`,
        "X-Requested-With": "jobtrail",
      },
    });
    expect(useToken2.status).toBe(401);
  });

  it("password change revokes all active refresh sessions", async () => {
    const session = await createAndLoginUser(
      h.app,
      "pwchange@example.com",
      "initial-strong-password",
    );

    const changeRes = await h.app.request("/api/v1/me/password", {
      method: "POST",
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        current_password: "initial-strong-password",
        new_password: "rotated-strong-password",
      }),
    });
    expect(changeRes.status).toBe(200);

    const refreshRes = await h.app.request("/api/v1/auth/refresh", {
      method: "POST",
      headers: {
        cookie: `jt_refresh=${session.refreshCookie}`,
        "X-Requested-With": "jobtrail",
      },
    });
    expect(refreshRes.status).toBe(401);
  });

  it("enforces PAT scopes and supports token create/list/revoke", async () => {
    const session = await createAndLoginUser(h.app, "pat@example.com");

    const createRes = await h.app.request("/api/v1/tokens", {
      method: "POST",
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: "Chrome Extension", scopes: ["capture"] }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { id: string; token: string };
    expect(created.token.startsWith("jt_")).toBe(true);

    // PAT can read /me but cannot call JWT-only routes like /tokens or /me/password
    const meWithPat = await h.app.request("/api/v1/me", {
      headers: { authorization: `Bearer ${created.token}` },
    });
    expect(meWithPat.status).toBe(200);

    const tokensWithPat = await h.app.request("/api/v1/tokens", {
      headers: { authorization: `Bearer ${created.token}` },
    });
    expect(tokensWithPat.status).toBe(403);
    expect(((await tokensWithPat.json()) as ErrorResponse).error.code).toBe("scope_missing");

    // Revoke PAT
    const revokeRes = await h.app.request(`/api/v1/tokens/${created.id}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${session.accessToken}` },
    });
    expect(revokeRes.status).toBe(200);

    const meAfterRevoke = await h.app.request("/api/v1/me", {
      headers: { authorization: `Bearer ${created.token}` },
    });
    expect(meAfterRevoke.status).toBe(401);
  });

  it("updates profile, rotates calendar token, reports usage, and deletes account", async () => {
    const session = await createAndLoginUser(h.app, "me@example.com");

    const badTz = await h.app.request("/api/v1/me", {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ timezone: "Not/A_Zone" }),
    });
    expect(badTz.status).toBe(400);

    const patchRes = await h.app.request("/api/v1/me", {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        display_name: "Mahin",
        timezone: "America/New_York",
        followup_after_days: 10,
      }),
    });
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as {
      display_name: string;
      timezone: string;
      followup_after_days: number;
    };
    expect(updated.display_name).toBe("Mahin");
    expect(updated.timezone).toBe("America/New_York");
    expect(updated.followup_after_days).toBe(10);

    const usageRes = await h.app.request("/api/v1/me/usage", {
      headers: { authorization: `Bearer ${session.accessToken}` },
    });
    expect(usageRes.status).toBe(200);

    const calRes = await h.app.request("/api/v1/me/calendar-token/rotate", {
      method: "POST",
      headers: { authorization: `Bearer ${session.accessToken}` },
    });
    expect(calRes.status).toBe(200);
    const calBody = (await calRes.json()) as { calendar_url: string };
    expect(calBody.calendar_url).toMatch(/\/api\/v1\/calendar\/.+\.ics$/);

    const wrongDelete = await h.app.request("/api/v1/me", {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ confirm_email: "wrong@example.com" }),
    });
    expect(wrongDelete.status).toBe(400);

    const deleteRes = await h.app.request("/api/v1/me", {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ confirm_email: "me@example.com" }),
    });
    expect(deleteRes.status).toBe(200);
  });

  it("supports JWT_SECRET_PREVIOUS during secret rotation", async () => {
    const oldEnv = makeTestEnv({ JWT_SECRET: "old-jwt-secret-must-be-32-chars-minimum" });
    const newEnv = makeTestEnv({
      JWT_SECRET: "new-jwt-secret-must-be-32-chars-minimum",
      JWT_SECRET_PREVIOUS: "old-jwt-secret-must-be-32-chars-minimum",
    });

    const token = await signAccessJwt("00000000-0000-0000-0000-000000000001", oldEnv, h.clock);
    const verified = await verifyAccessJwt(token, newEnv, h.clock);
    expect(verified).toEqual({ ok: true, userId: "00000000-0000-0000-0000-000000000001" });
  });
});
