import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { FakeClock } from "../src/clock/clock.js";
import { createDb, createPool } from "../src/db/pool.js";
import { runMigrations } from "../src/db/migrate.js";
import { createLogger } from "../src/logger/logger.js";
import type { PushPayload, PushSender, PushSubscriptionRecord } from "../src/modules/push/sender.js";
import { InMemoryRateLimiter } from "../src/ratelimit/limiter.js";
import { createAndLoginUser, makeTestEnv, resetDatabase, testDbUrl } from "./helpers.js";

describe("Web Push endpoints and tick dispatch", () => {
  let pool: ReturnType<typeof createPool>;
  let db: ReturnType<typeof createDb>;
  let clock: FakeClock;
  let limiter: InMemoryRateLimiter;
  const sentPushes: Array<{ endpoint: string; payload: PushPayload }> = [];
  let expireNext = false;

  const fakePush: PushSender = {
    isEnabled: () => true,
    getPublicKey: () => "BTestPublicKey1234567890",
    async send(sub: PushSubscriptionRecord, payload: PushPayload) {
      if (expireNext) {
        expireNext = false;
        return { ok: false, expired: true, error: "410 Gone" };
      }
      sentPushes.push({ endpoint: sub.endpoint, payload });
      return { ok: true };
    },
  };

  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    pool = createPool(testDbUrl, 4);
    db = createDb(pool);
    clock = new FakeClock("2026-12-04T09:00:00Z");
    limiter = new InMemoryRateLimiter(clock);
    app = createApp({
      db,
      env: makeTestEnv(),
      clock,
      logger: createLogger("error"),
      limiter,
      push: fakePush,
    });
  });

  beforeEach(async () => {
    await resetDatabase(db);
    sentPushes.length = 0;
    expireNext = false;
    clock.set("2026-12-04T09:00:00Z");
    limiter.clear();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it("subscribes, dispatches on cron tick, cleans up expired endpoints, and isolates users", async () => {
    const userA = await createAndLoginUser(app, "push-a@example.com");
    const userB = await createAndLoginUser(app, "push-b@example.com");

    const cfgRes = await app.request("/api/v1/push/config", {
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect(cfgRes.status).toBe(200);
    expect(await cfgRes.json()).toEqual({
      enabled: true,
      public_key: "BTestPublicKey1234567890",
      subscribed_count: 0,
    });

    const subRes = await app.request("/api/v1/push/subscribe", {
      method: "POST",
      headers: {
        authorization: `Bearer ${userA.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        endpoint: "https://push.example.com/sub/a1",
        keys: { p256dh: "p256dh-test-key-value-1234", auth: "auth-test-1234" },
      }),
    });
    expect(subRes.status).toBe(200);

    // User B cannot unsubscribe User A's endpoint
    await app.request("/api/v1/push/subscribe", {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${userB.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ endpoint: "https://push.example.com/sub/a1" }),
    });

    const cfgAfterB = await app.request("/api/v1/push/config", {
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect(((await cfgAfterB.json()) as { subscribed_count: number }).subscribed_count).toBe(1);

    // Schedule due reminder and trigger tick
    await app.request("/api/v1/reminders", {
      method: "POST",
      headers: {
        authorization: `Bearer ${userA.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        title: "Follow up push test",
        due_at: "2026-12-04T09:05:00Z",
        kind: "custom",
      }),
    });
    clock.set("2026-12-04T09:10:00Z");

    const tickRes = await app.request("/api/v1/internal/cron/tick", {
      method: "POST",
      headers: { "X-Cron-Secret": "test-cron-secret-that-is-at-least-32-chars" },
    });
    expect(tickRes.status).toBe(200);
    expect(sentPushes.some((p) => p.payload.body === "Follow up push test")).toBe(true);

    // Test push with 410 Gone removes expired subscription automatically
    expireNext = true;
    const testRes = await app.request("/api/v1/push/test", {
      method: "POST",
      headers: { authorization: `Bearer ${userA.accessToken}` },
    });
    expect(testRes.status).toBe(200);
    expect(await testRes.json()).toEqual({ sent: 0, removed: 1 });
  });
});
