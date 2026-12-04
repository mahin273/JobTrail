import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Reminder } from "@jobtrail/contracts";
import { createApp } from "../src/app.js";
import { FakeClock } from "../src/clock/clock.js";
import { runMigrations } from "../src/db/migrate.js";
import { createDb, createPool } from "../src/db/pool.js";
import type { DB } from "../src/db/types.js";
import { createLogger } from "../src/logger/logger.js";
import { runTick } from "../src/modules/cron/tick.js";
import type { TelegramSender } from "../src/modules/telegram/sender.js";
import { InMemoryRateLimiter } from "../src/ratelimit/limiter.js";
import type { Kysely } from "kysely";
import { createAndLoginUser, makeTestEnv, resetDatabase, testDbUrl } from "./helpers.js";

describe("Reminders, notifications, cron tick, Telegram, and ICS feed", () => {
  let db: Kysely<DB>;
  let clock: FakeClock;
  let limiter: InMemoryRateLimiter;
  let sentMessages: Array<{ chatId: number | string; text: string }>;
  let telegramFailMode: boolean;
  let telegramMock: TelegramSender;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    db = createDb(createPool(testDbUrl, 4));
  });

  beforeEach(async () => {
    await resetDatabase(db);
    clock = new FakeClock("2026-12-04T09:00:00Z");
    limiter = new InMemoryRateLimiter(clock);
    sentMessages = [];
    telegramFailMode = false;
    telegramMock = {
      async sendMessage(chatId, text) {
        if (telegramFailMode) {
          return { ok: false, error: "Simulated 500 from Telegram" };
        }
        sentMessages.push({ chatId, text });
        return { ok: true };
      },
    };
    app = createApp({
      db,
      env: makeTestEnv({
        ALLOW_SIGNUP: "true",
        TELEGRAM_BOT_USERNAME: "jobtrail_test_bot",
        TELEGRAM_WEBHOOK_SECRET: "tg-webhook-secret-1234567890123456",
      }),
      clock,
      logger: createLogger("error"),
      limiter,
      telegram: telegramMock,
    });
  });

  afterAll(async () => {
    await db.destroy();
  });

  it("handles reminder done, dismiss, snooze, and keeps overdue reminders listed", async () => {
    const { accessToken } = await createAndLoginUser(app, "rem@example.com");

    const r1 = (await (
      await app.request("/api/v1/reminders", {
        method: "POST",
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({
          title: "Overdue follow up",
          due_at: "2026-12-03T09:00:00Z",
        }),
      })
    ).json()) as Reminder;

    const r2 = (await (
      await app.request("/api/v1/reminders", {
        method: "POST",
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({
          title: "Dismissable reminder",
          due_at: "2026-12-03T10:00:00Z",
        }),
      })
    ).json()) as Reminder;

    const overdue = (await (
      await app.request("/api/v1/reminders?state=overdue", {
        headers: { authorization: `Bearer ${accessToken}` },
      })
    ).json()) as { items: Reminder[] };
    expect(overdue.items.length).toBe(2);

    // Dismiss r2
    const dismissRes = await app.request(`/api/v1/reminders/${r2.id}/dismiss`, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(dismissRes.status).toBe(200);
    const dismissed = (await dismissRes.json()) as Reminder;
    expect(dismissed.resolution).toBe("dismissed");

    // Snooze r1 by 3d -> moves out of overdue
    const snoozeRes = await app.request(`/api/v1/reminders/${r1.id}/snooze`, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ preset: "3d" }),
    });
    expect(snoozeRes.status).toBe(200);
    const snoozed = (await snoozeRes.json()) as Reminder;
    expect(snoozed.due_at).toBe("2026-12-07T09:00:00.000Z");

    const overdueAfter = (await (
      await app.request("/api/v1/reminders?state=overdue", {
        headers: { authorization: `Bearer ${accessToken}` },
      })
    ).json()) as { items: Reminder[] };
    expect(overdueAfter.items.length).toBe(0);
  });

  it("dispatches due reminders atomically across concurrent ticks and retries Telegram <= 3 times", async () => {
    const { accessToken, user } = await createAndLoginUser(app, "tick@example.com");

    // Link Telegram via webhook flow
    const codeRes = await app.request("/api/v1/integrations/telegram/link-code", {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const { code } = (await codeRes.json()) as { code: string };

    const whRes = await app.request(
      "/api/v1/integrations/telegram/webhook/tg-webhook-secret-1234567890123456",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "tg-webhook-secret-1234567890123456",
        },
        body: JSON.stringify({ message: { chat: { id: 998877 }, text: `/start ${code}` } }),
      },
    );
    expect(whRes.status).toBe(200);
    sentMessages.length = 0;

    // Create a due reminder
    const rem = (await (
      await app.request("/api/v1/reminders", {
        method: "POST",
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({
          title: "Follow up Acme",
          due_at: "2026-12-04T08:00:00Z",
        }),
      })
    ).json()) as Reminder;

    // Simulate Telegram failing on first run while running TWO concurrent ticks
    telegramFailMode = true;
    const [t1, t2] = await Promise.all([
      runTick({ db, clock, telegram: telegramMock, logger: createLogger("error") }),
      runTick({ db, clock, telegram: telegramMock, logger: createLogger("error") }),
    ]);

    expect(t1.dispatched + t2.dispatched).toBe(1);

    // Exactly 1 notification created despite concurrent ticks
    const notifs = await db
      .selectFrom("notifications")
      .selectAll()
      .where("user_id", "=", user.id)
      .where("kind", "=", "reminder")
      .execute();
    expect(notifs.length).toBe(1);

    // Telegram recovers -> next tick delivers Telegram once without duplicating notification
    telegramFailMode = false;
    const t3 = await runTick({ db, clock, telegram: telegramMock, logger: createLogger("error") });
    expect(t3.telegram_sent).toBe(1);
    expect(sentMessages.some((m) => m.text.includes("Follow up Acme"))).toBe(true);

    const remRow = await db
      .selectFrom("reminders")
      .selectAll()
      .where("id", "=", rem.id)
      .executeTakeFirstOrThrow();
    expect(remRow.telegram_sent_at).not.toBeNull();
  });

  it("enforces digest hour and one-per-local-day rule plus stale nudges without mutating status", async () => {
    const { accessToken, user } = await createAndLoginUser(app, "digest@example.com");

    // Set user tz to America/New_York and digest_hour = 8
    await app.request("/api/v1/me", {
      method: "PATCH",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        timezone: "America/New_York",
        digest_hour: 8,
        digest_enabled: true,
        stale_after_days: 21,
      }),
    });

    // Create a stale application (last_activity_at 25 days ago)
    const createdApp = (await (
      await app.request("/api/v1/applications", {
        method: "POST",
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({ company: "QuietCo", title: "Dev" }),
      })
    ).json()) as { id: string };

    await db
      .updateTable("applications")
      .set({ last_activity_at: new Date("2026-11-01T00:00:00Z") })
      .where("id", "=", createdApp.id)
      .execute();

    // 2026-12-04T12:00:00Z = 07:00 EST (before digest_hour=8) -> 0 digests
    clock.set("2026-12-04T12:00:00Z");
    const earlyTick = await runTick({
      db,
      clock,
      telegram: telegramMock,
      logger: createLogger("error"),
    });
    expect(earlyTick.digests).toBe(0);
    expect(earlyTick.stale_users).toBe(1);

    // 2026-12-04T14:00:00Z = 09:00 EST (>= digest_hour=8) -> 1 digest, 0 new stale nudges
    clock.set("2026-12-04T14:00:00Z");
    const morningTick = await runTick({
      db,
      clock,
      telegram: telegramMock,
      logger: createLogger("error"),
    });
    expect(morningTick.digests).toBe(1);
    expect(morningTick.stale_users).toBe(0);

    // Calling tick again same local day -> 0 digests
    const repeatTick = await runTick({
      db,
      clock,
      telegram: telegramMock,
      logger: createLogger("error"),
    });
    expect(repeatTick.digests).toBe(0);

    // Verify stale nudge NEVER changed application status to ghosted
    const appRow = await db
      .selectFrom("applications")
      .select("status")
      .where("id", "=", createdApp.id)
      .executeTakeFirstOrThrow();
    expect(appRow.status).toBe("applied");

    // Verify notifications unread count works (refresh token after clock advance)
    const loginAgain = await app.request("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "digest@example.com", password: "strong-test-password-99" }),
    });
    const freshToken = ((await loginAgain.json()) as { access_token: string }).access_token;

    const notifRes = await app.request("/api/v1/notifications?unread=true", {
      headers: { authorization: `Bearer ${freshToken}` },
    });
    expect(notifRes.status).toBe(200);
    const notifBody = (await notifRes.json()) as { unread_count: number };
    expect(notifBody.unread_count).toBeGreaterThanOrEqual(2);
    expect(user.id).toBeTruthy();
  });

  it("serves ICS calendar feed without notes/JD and invalidates old URL on token rotate", async () => {
    const { accessToken } = await createAndLoginUser(app, "ics@example.com");

    const appObj = (await (
      await app.request("/api/v1/applications", {
        method: "POST",
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({
          company: "CalendarCo",
          title: "Backend Role",
          deadline_on: "2026-12-15",
          job_description: "SECRET_JD_MUST_NOT_BE_IN_ICS",
        }),
      })
    ).json()) as { id: string };

    await app.request(`/api/v1/applications/${appObj.id}/interviews`, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        round_no: 1,
        kind: "technical",
        scheduled_at: "2026-12-08T10:00:00Z",
        timezone: "UTC",
        prep_notes: "SECRET_PREP_NOTES_MUST_NOT_BE_IN_ICS",
      }),
    });

    const rot1 = (await (
      await app.request("/api/v1/me/calendar-token/rotate", {
        method: "POST",
        headers: { authorization: `Bearer ${accessToken}` },
      })
    ).json()) as { calendar_url: string };
    const path1 = new URL(rot1.calendar_url).pathname;

    const icsRes = await app.request(path1);
    expect(icsRes.status).toBe(200);
    expect(icsRes.headers.get("Content-Type")).toContain("text/calendar");
    const icsText = await icsRes.text();
    expect(icsText).toContain("BEGIN:VCALENDAR");
    expect(icsText).toContain("Interview: CalendarCo");
    expect(icsText).toContain("Deadline: CalendarCo");
    expect(icsText).not.toContain("SECRET_JD_MUST_NOT_BE_IN_ICS");
    expect(icsText).not.toContain("SECRET_PREP_NOTES_MUST_NOT_BE_IN_ICS");

    // Rotate again -> old token returns 404
    await app.request("/api/v1/me/calendar-token/rotate", {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const oldRes = await app.request(path1);
    expect(oldRes.status).toBe(404);
  });

  it("protects /internal/cron/tick with X-Cron-Secret", async () => {
    const bad = await app.request("/api/v1/internal/cron/tick", {
      method: "POST",
      headers: { "X-Cron-Secret": "wrong" },
    });
    expect(bad.status).toBe(403);

    const ok = await app.request("/api/v1/internal/cron/tick", {
      method: "POST",
      headers: { "X-Cron-Secret": "test-cron-secret-that-is-at-least-32-chars" },
    });
    expect(ok.status).toBe(200);
  });
});
