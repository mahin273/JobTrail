import type { CronTickResponse } from "@jobtrail/contracts";
import { sql } from "kysely";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import { addDaysToIsoDate, dateColumnToIso, formatLocalDate, localDateTimeToUtc } from "../../clock/timezone.js";
import { withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import type { Logger } from "../../logger/logger.js";
import { sendPushToUser, type PushSender } from "../push/sender.js";
import type { TelegramSender } from "../telegram/sender.js";

function getLocalHour(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Number(parts.find((p) => p.type === "hour")?.value ?? 0);
}

export async function runTick(deps: {
  db: Kysely<DB>;
  clock: Clock;
  telegram: TelegramSender;
  push?: PushSender;
  logger: Logger;
}): Promise<CronTickResponse> {
  const startMs = Date.now();
  const now = deps.clock.now();
  let dispatched = 0;
  let claimedRows: Array<{
    id: string;
    user_id: string;
    application_id: string | null;
    title: string;
  }> = [];
  let telegramSent = 0;
  let digests = 0;
  let staleUsers = 0;
  let cleaned = 0;

  // Step 1: Claim due reminders atomically (FOR UPDATE SKIP LOCKED) and create in-app notifications
  try {
    dispatched = await withTransaction(deps.db, async (trx) => {
      const claimed = await sql<{
        id: string;
        user_id: string;
        application_id: string | null;
        title: string;
      }>`
        WITH due AS (
          SELECT id FROM reminders
          WHERE dispatched_at IS NULL AND done_at IS NULL AND due_at <= ${now}
          ORDER BY due_at
          LIMIT 100
          FOR UPDATE SKIP LOCKED
        )
        UPDATE reminders r
        SET dispatched_at = ${now}
        FROM due
        WHERE r.id = due.id
        RETURNING r.id, r.user_id, r.application_id, r.title
      `.execute(trx);

      if (claimed.rows.length > 0) {
        await trx
          .insertInto("notifications")
          .values(
            claimed.rows.map((r) => ({
              user_id: r.user_id,
              kind: "reminder" as const,
              title: r.title,
              body: "Reminder due",
              application_id: r.application_id,
              reminder_id: r.id,
              created_at: now,
            })),
          )
          .execute();
      }
      claimedRows = claimed.rows;
      return claimed.rows.length;
    });
  } catch (err) {
    deps.logger.error("tick_dispatch_failed", { error: String(err) });
  }

  // Best-effort Web Push delivery for claimed due reminders
  if (deps.push?.isEnabled() && claimedRows.length > 0) {
    for (const item of claimedRows) {
      try {
        await sendPushToUser(
          deps.db,
          deps.push,
          deps.logger,
          item.user_id,
          {
            title: "JobTrail reminder",
            body: item.title,
            url: item.application_id ? `/applications/${item.application_id}` : "/",
          },
          now,
        );
      } catch (err) {
        deps.logger.error("tick_push_failed", { error: String(err) });
      }
    }
  }

  // Step 2: Telegram delivery (best-effort, max 3 attempts)
  try {
    const pendingTg = await deps.db
      .selectFrom("reminders as r")
      .innerJoin("telegram_links as t", "t.user_id", "r.user_id")
      .select(["r.id", "r.title", "r.dispatch_attempts", "t.chat_id"])
      .where("r.dispatched_at", "is not", null)
      .where("r.telegram_sent_at", "is", null)
      .where("r.done_at", "is", null)
      .where("r.dispatch_attempts", "<", 3)
      .orderBy("r.due_at", "asc")
      .limit(100)
      .execute();

    for (const item of pendingTg) {
      const res = await deps.telegram.sendMessage(item.chat_id, `Reminder: ${item.title}`);
      if (res.ok) {
        await deps.db
          .updateTable("reminders")
          .set({ telegram_sent_at: now })
          .where("id", "=", item.id)
          .execute();
        telegramSent += 1;
      } else {
        await deps.db
          .updateTable("reminders")
          .set({
            dispatch_attempts: item.dispatch_attempts + 1,
            last_error: res.error.slice(0, 500),
          })
          .where("id", "=", item.id)
          .execute();
      }
    }
  } catch (err) {
    deps.logger.error("tick_telegram_failed", { error: String(err) });
  }

  // Step 3: Daily digests
  try {
    const users = await deps.db
      .selectFrom("users")
      .leftJoin("telegram_links as t", "t.user_id", "users.id")
      .select([
        "users.id",
        "users.timezone",
        "users.digest_hour",
        "users.digest_enabled",
        "users.last_digest_on",
        "users.stale_after_days",
        "t.chat_id",
      ])
      .where("users.digest_enabled", "=", true)
      .execute();

    for (const u of users) {
      const localDate = formatLocalDate(now, u.timezone);
      const lastDigest = dateColumnToIso(u.last_digest_on);
      if (lastDigest && lastDigest >= localDate) continue;
      if (getLocalHour(now, u.timezone) < u.digest_hour) continue;

      const startOfToday = localDateTimeToUtc(localDate, 0, 0, u.timezone);
      const startOfTomorrow = localDateTimeToUtc(addDaysToIsoDate(localDate, 1), 0, 0, u.timezone);
      const in48h = new Date(now.getTime() + 48 * 60 * 60 * 1000);
      const in3Days = addDaysToIsoDate(localDate, 3);
      const staleCutoff = new Date(now.getTime() - u.stale_after_days * 24 * 60 * 60 * 1000);

      const [overdueRows, todayRows, iv48Rows, deadlineRows, staleRow] = await Promise.all([
        deps.db
          .selectFrom("reminders")
          .select(["title"])
          .where("user_id", "=", u.id)
          .where("done_at", "is", null)
          .where("due_at", "<", startOfToday)
          .orderBy("due_at", "asc")
          .limit(5)
          .execute(),
        deps.db
          .selectFrom("reminders")
          .select(["title"])
          .where("user_id", "=", u.id)
          .where("done_at", "is", null)
          .where("due_at", ">=", startOfToday)
          .where("due_at", "<", startOfTomorrow)
          .orderBy("due_at", "asc")
          .limit(5)
          .execute(),
        deps.db
          .selectFrom("interviews as iv")
          .innerJoin("applications as a", "a.id", "iv.application_id")
          .select(["a.company_name_snapshot", "iv.kind", "iv.scheduled_at"])
          .where("iv.user_id", "=", u.id)
          .where("iv.status", "in", ["scheduled", "rescheduled"])
          .where("iv.scheduled_at", ">=", now)
          .where("iv.scheduled_at", "<=", in48h)
          .orderBy("iv.scheduled_at", "asc")
          .execute(),
        deps.db
          .selectFrom("applications")
          .select(["company_name_snapshot", "deadline_on"])
          .where("user_id", "=", u.id)
          .where("archived_at", "is", null)
          .where("deadline_on", ">=", localDate as unknown as Date)
          .where("deadline_on", "<=", in3Days as unknown as Date)
          .execute(),
        deps.db
          .selectFrom("applications")
          .select(sql<string>`count(*)`.as("c"))
          .where("user_id", "=", u.id)
          .where("archived_at", "is", null)
          .where("status", "in", ["applied", "screening", "assessment", "interviewing"])
          .where("last_activity_at", "<", staleCutoff)
          .executeTakeFirst(),
      ]);

      const staleCount = Number(staleRow?.c ?? 0);
      const lines: string[] = [];
      if (overdueRows.length > 0) {
        lines.push(`Overdue (${overdueRows.length}): ${overdueRows.map((r) => r.title).join(" · ")}`);
      }
      if (todayRows.length > 0) {
        lines.push(`Today (${todayRows.length}): ${todayRows.map((r) => r.title).join(" · ")}`);
      }
      if (iv48Rows.length > 0) {
        lines.push(
          `Next 48h: ${iv48Rows.map((i) => `${i.company_name_snapshot} (${i.kind})`).join(" · ")}`,
        );
      }
      if (deadlineRows.length > 0) {
        lines.push(
          `Deadlines: ${deadlineRows.map((d) => `${d.company_name_snapshot} (${dateColumnToIso(d.deadline_on)})`).join(" · ")}`,
        );
      }
      if (staleCount > 0) {
        lines.push(`Stale: ${staleCount} applications quiet for ${u.stale_after_days}+ days`);
      }

      // Always mark last_digest_on so empty digests are skipped without repeating checks
      await deps.db
        .updateTable("users")
        .set({ last_digest_on: localDate as unknown as Date })
        .where("id", "=", u.id)
        .execute();

      if (lines.length === 0) continue;

      const summaryText = `JobTrail — ${localDate}\n${lines.join("\n")}`;
      await deps.db
        .insertInto("notifications")
        .values({
          user_id: u.id,
          kind: "digest",
          title: `Daily digest (${localDate})`,
          body: lines.join(" | "),
          created_at: now,
        })
        .execute();

      if (u.chat_id) {
        await deps.telegram.sendMessage(u.chat_id, summaryText);
      }
      if (deps.push?.isEnabled()) {
        await sendPushToUser(
          deps.db,
          deps.push,
          deps.logger,
          u.id,
          {
            title: `JobTrail daily digest (${localDate})`,
            body: lines.join(" · "),
            url: "/",
          },
          now,
        );
      }
      digests += 1;
    }
  } catch (err) {
    deps.logger.error("tick_digest_failed", { error: String(err) });
  }

  // Step 4: Stale nudges (at most once per stale_after_days)
  try {
    const users = await deps.db
      .selectFrom("users")
      .select(["id", "stale_after_days"])
      .execute();

    for (const u of users) {
      const staleCutoff = new Date(now.getTime() - u.stale_after_days * 24 * 60 * 60 * 1000);
      const staleCountRow = await deps.db
        .selectFrom("applications")
        .select(sql<string>`count(*)`.as("c"))
        .where("user_id", "=", u.id)
        .where("archived_at", "is", null)
        .where("status", "in", ["applied", "screening", "assessment", "interviewing"])
        .where("last_activity_at", "<", staleCutoff)
        .executeTakeFirst();

      const count = Number(staleCountRow?.c ?? 0);
      if (count === 0) continue;

      const recentNudge = await deps.db
        .selectFrom("notifications")
        .select("id")
        .where("user_id", "=", u.id)
        .where("kind", "=", "stale")
        .where("created_at", ">=", staleCutoff)
        .limit(1)
        .executeTakeFirst();

      if (recentNudge) continue;

      await deps.db
        .insertInto("notifications")
        .values({
          user_id: u.id,
          kind: "stale",
          title: `${count} application(s) quiet for ${u.stale_after_days}+ days`,
          body: "Review stale applications on /applications?stale=true",
          created_at: now,
        })
        .execute();
      staleUsers += 1;
    }
  } catch (err) {
    deps.logger.error("tick_stale_failed", { error: String(err) });
  }

  // Step 5: Cleanup expired tokens, link codes, and old read notifications
  try {
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const [rtDel, tgDel, notifDel] = await Promise.all([
      deps.db.deleteFrom("refresh_tokens").where("expires_at", "<", now).executeTakeFirst(),
      deps.db.deleteFrom("telegram_link_codes").where("expires_at", "<", now).executeTakeFirst(),
      deps.db
        .deleteFrom("notifications")
        .where("read_at", "is not", null)
        .where("read_at", "<", ninetyDaysAgo)
        .executeTakeFirst(),
    ]);
    cleaned =
      Number(rtDel.numDeletedRows) +
      Number(tgDel.numDeletedRows) +
      Number(notifDel.numDeletedRows);
  } catch (err) {
    deps.logger.error("tick_cleanup_failed", { error: String(err) });
  }

  const summary = {
    dispatched,
    telegram_sent: telegramSent,
    digests,
    stale_users: staleUsers,
    cleaned,
  };
  deps.logger.info("tick_completed", { ...summary, duration_ms: Date.now() - startMs });
  return summary;
}
