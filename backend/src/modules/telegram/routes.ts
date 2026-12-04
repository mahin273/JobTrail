import crypto from "node:crypto";
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  ErrorResponseSchema,
  OkResponseSchema,
  TelegramLinkCodeResponseSchema,
} from "@jobtrail/contracts";
import type { Context } from "hono";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";
import { withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import {
  type AuthVariables,
  createAuthMiddleware,
  requireJwtOnly,
} from "../../http/auth-middleware.js";
import { AppError } from "../../http/errors.js";
import type { AppVariables } from "../../http/middleware.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import { constantTimeEqualString, sha256Buffer } from "../auth/password.js";
import { listReminders } from "../reminders/service.js";
import type { TelegramSender } from "./sender.js";

export function registerTelegramRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: {
    db: Kysely<DB>;
    env: Env;
    clock: Clock;
    limiter: InMemoryRateLimiter;
    telegram: TelegramSender;
  },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const createLinkCodeRoute = createRoute({
    method: "post",
    path: "/api/v1/integrations/telegram/link-code",
    tags: ["Integrations"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      201: {
        description: "One-time Telegram link code (valid 15 min)",
        content: { "application/json": { schema: TelegramLinkCodeResponseSchema } },
      },
    },
  });

  app.openapi(createLinkCodeRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const code = crypto.randomBytes(12).toString("base64url");
    const expiresAt = new Date(deps.clock.now().getTime() + 15 * 60 * 1000);

    await deps.db.deleteFrom("telegram_link_codes").where("user_id", "=", userId).execute();
    await deps.db
      .insertInto("telegram_link_codes")
      .values({
        code_hash: sha256Buffer(code),
        user_id: userId,
        expires_at: expiresAt,
      })
      .execute();

    return c.json(
      {
        code,
        bot_username: deps.env.TELEGRAM_BOT_USERNAME,
        expires_at: expiresAt.toISOString(),
      },
      201,
    );
  });

  const unlinkRoute = createRoute({
    method: "delete",
    path: "/api/v1/integrations/telegram",
    tags: ["Integrations"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "Telegram unlinked",
        content: { "application/json": { schema: OkResponseSchema } },
      },
    },
  });

  app.openapi(unlinkRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    await deps.db.deleteFrom("telegram_links").where("user_id", "=", userId).execute();
    return c.json({ ok: true as const }, 200);
  });

  const webhookRoute = createRoute({
    method: "post",
    path: "/api/v1/integrations/telegram/webhook/{secret}",
    tags: ["Integrations"],
    request: {
      params: z.object({ secret: z.string().min(1) }),
    },
    responses: {
      200: {
        description: "Webhook processed",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      403: { description: "Forbidden", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(webhookRoute, async (c) => {
    deps.limiter.enforce("telegram:webhook", 60, 60_000);

    const expected = deps.env.TELEGRAM_WEBHOOK_SECRET;
    if (!expected) {
      throw new AppError(403, "forbidden", "Telegram webhook is not configured.");
    }
    const { secret } = c.req.valid("param");
    const headerSecret = c.req.header("X-Telegram-Bot-Api-Secret-Token") ?? "";
    if (
      !constantTimeEqualString(secret, expected) ||
      !constantTimeEqualString(headerSecret, expected)
    ) {
      throw new AppError(403, "forbidden", "Invalid webhook secret.");
    }

    const update = (await c.req.json().catch(() => ({}))) as {
      message?: {
        chat?: { id?: number | string };
        text?: string;
      };
    };

    const chatId = update.message?.chat?.id;
    const text = (update.message?.text ?? "").trim();
    if (chatId === undefined || !text) {
      return c.json({ ok: true as const }, 200);
    }

    const now = deps.clock.now();
    if (text.startsWith("/start")) {
      const code = text.split(/\s+/)[1]?.trim();
      if (!code) {
        await deps.telegram.sendMessage(chatId, "Send /start <code> from JobTrail Settings to link.");
        return c.json({ ok: true as const }, 200);
      }

      const codeRow = await deps.db
        .selectFrom("telegram_link_codes")
        .select(["user_id", "expires_at"])
        .where("code_hash", "=", sha256Buffer(code))
        .executeTakeFirst();

      if (!codeRow || codeRow.expires_at.getTime() <= now.getTime()) {
        await deps.telegram.sendMessage(chatId, "Invalid or expired link code.");
        return c.json({ ok: true as const }, 200);
      }

      await withTransaction(deps.db, async (trx) => {
        await trx.deleteFrom("telegram_links").where("chat_id", "=", String(chatId)).execute();
        await trx
          .insertInto("telegram_links")
          .values({ user_id: codeRow.user_id, chat_id: String(chatId) })
          .onConflict((oc) => oc.column("user_id").doUpdateSet({ chat_id: String(chatId), linked_at: now }))
          .execute();
        await trx
          .deleteFrom("telegram_link_codes")
          .where("code_hash", "=", sha256Buffer(code))
          .execute();
      });

      await deps.telegram.sendMessage(chatId, "Linked ✔ You will receive JobTrail reminders here.");
      return c.json({ ok: true as const }, 200);
    }

    const linked = await deps.db
      .selectFrom("telegram_links")
      .select(["user_id"])
      .where("chat_id", "=", String(chatId))
      .executeTakeFirst();

    if (!linked) {
      // Unknown chats are ignored silently (§12.6)
      return c.json({ ok: true as const }, 200);
    }

    if (text.startsWith("/today")) {
      const [overdue, today] = await Promise.all([
        listReminders(deps.db, deps.clock, linked.user_id, { state: "overdue" }),
        listReminders(deps.db, deps.clock, linked.user_id, { state: "today" }),
      ]);
      const lines: string[] = [];
      if (overdue.length > 0) {
        lines.push(`Overdue (${overdue.length}): ${overdue.map((r) => r.title).join(" · ")}`);
      }
      if (today.length > 0) {
        lines.push(`Today (${today.length}): ${today.map((r) => r.title).join(" · ")}`);
      }
      await deps.telegram.sendMessage(
        chatId,
        lines.length > 0 ? lines.join("\n") : "No overdue or today reminders.",
      );
      return c.json({ ok: true as const }, 200);
    }

    if (text.startsWith("/help")) {
      await deps.telegram.sendMessage(
        chatId,
        "Commands:\n/today — list overdue & today's reminders\n/start <code> — link account\n/help — show this help",
      );
    }

    return c.json({ ok: true as const }, 200);
  });
}
