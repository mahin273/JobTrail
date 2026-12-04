import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "@jobtrail/contracts";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import { dateColumnToIso } from "../../clock/timezone.js";
import type { Env } from "../../config/env.js";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import type { AppVariables } from "../../http/middleware.js";
import { sha256Buffer } from "../auth/password.js";
import { buildIcsFeed, type IcsEventInput } from "./ics.js";

export function registerCalendarRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock },
) {
  const icsRoute = createRoute({
    method: "get",
    path: "/api/v1/calendar/{tokenFile}",
    tags: ["Calendar"],
    request: {
      params: z.object({
        tokenFile: z.string().regex(/^[A-Za-z0-9_-]{16,128}\.ics$/),
      }),
    },
    responses: {
      200: {
        description: "ICS calendar feed",
        content: { "text/calendar": { schema: z.string() } },
      },
      404: {
        description: "Invalid or rotated token",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(icsRoute, async (c) => {
    const { tokenFile } = c.req.valid("param");
    const rawToken = tokenFile.replace(/\.ics$/, "");
    const tokenHash = sha256Buffer(rawToken);

    const user = await deps.db
      .selectFrom("users")
      .select(["id"])
      .where("calendar_token_hash", "=", tokenHash)
      .executeTakeFirst();

    if (!user) {
      throw new AppError(404, "not_found", "Calendar feed not found.");
    }

    const now = deps.clock.now();
    const [interviews, deadlines, reminders] = await Promise.all([
      deps.db
        .selectFrom("interviews as iv")
        .innerJoin("applications as a", "a.id", "iv.application_id")
        .select([
          "iv.id",
          "iv.kind",
          "iv.scheduled_at",
          "iv.duration_min",
          "iv.location_or_link",
          "iv.updated_at",
          "a.company_name_snapshot",
          "a.title",
        ])
        .where("iv.user_id", "=", user.id)
        .where("iv.status", "in", ["scheduled", "rescheduled"])
        .execute(),
      deps.db
        .selectFrom("applications")
        .select(["id", "company_name_snapshot", "title", "deadline_on", "updated_at"])
        .where("user_id", "=", user.id)
        .where("archived_at", "is", null)
        .where("deadline_on", "is not", null)
        .execute(),
      deps.db
        .selectFrom("reminders")
        .select(["id", "title", "due_at", "updated_at"])
        .where("user_id", "=", user.id)
        .where("done_at", "is", null)
        .execute(),
    ]);

    const events: IcsEventInput[] = [];

    for (const iv of interviews) {
      events.push({
        uid: `iv-${iv.id}`,
        sequence: Math.floor(iv.updated_at.getTime() / 1000),
        summary: `Interview: ${iv.company_name_snapshot} — ${iv.title} (${iv.kind})`,
        start: iv.scheduled_at,
        end: new Date(iv.scheduled_at.getTime() + iv.duration_min * 60 * 1000),
        location: iv.location_or_link || undefined,
        dtstamp: now,
      });
    }

    for (const d of deadlines) {
      const ymd = dateColumnToIso(d.deadline_on);
      if (!ymd) continue;
      events.push({
        uid: `dl-${d.id}`,
        sequence: Math.floor(d.updated_at.getTime() / 1000),
        summary: `Deadline: ${d.company_name_snapshot} — ${d.title}`,
        start: now,
        allDayDate: ymd,
        dtstamp: now,
      });
    }

    for (const r of reminders) {
      events.push({
        uid: `rem-${r.id}`,
        sequence: Math.floor(r.updated_at.getTime() / 1000),
        summary: r.title,
        start: r.due_at,
        end: new Date(r.due_at.getTime() + 15 * 60 * 1000),
        dtstamp: now,
      });
    }

    const ics = buildIcsFeed(events);
    return c.body(ics, 200, {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, max-age=300",
    });
  });
}
