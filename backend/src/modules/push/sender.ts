import type { Kysely } from "kysely";
import * as webpush from "web-push";
import type { Env } from "../../config/env.js";
import type { DB } from "../../db/types.js";
import type { Logger } from "../../logger/logger.js";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSender {
  isEnabled(): boolean;
  getPublicKey(): string | null;
  send(
    sub: PushSubscriptionRecord,
    payload: PushPayload,
  ): Promise<{ ok: true } | { ok: false; expired: boolean; error: string }>;
}

export function createWebPushSender(env: Env): PushSender {
  const publicKey = env.VAPID_PUBLIC_KEY.trim();
  const privateKey = env.VAPID_PRIVATE_KEY.trim();
  const subject = env.VAPID_SUBJECT.trim() || "mailto:admin@jobtrail.local";
  const enabled = Boolean(publicKey && privateKey);

  return {
    isEnabled: () => enabled,
    getPublicKey: () => (enabled ? publicKey : null),
    async send(sub, payload) {
      if (!enabled) {
        return { ok: false, expired: false, error: "Web Push VAPID keys not configured" };
      }
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload),
          {
            vapidDetails: {
              subject,
              publicKey,
              privateKey,
            },
            TTL: 3600,
          },
        );
        return { ok: true };
      } catch (err) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode: unknown }).statusCode)
            : 0;
        const expired = statusCode === 404 || statusCode === 410;
        return { ok: false, expired, error: String(err) };
      }
    },
  };
}

export async function sendPushToUser(
  db: Kysely<DB>,
  push: PushSender | undefined,
  logger: Logger,
  userId: string,
  payload: PushPayload,
  now = new Date(),
): Promise<{ sent: number; removed: number }> {
  if (!push || !push.isEnabled()) return { sent: 0, removed: 0 };

  const subs = await db
    .selectFrom("push_subscriptions")
    .select(["id", "endpoint", "p256dh", "auth"])
    .where("user_id", "=", userId)
    .execute();

  let sent = 0;
  let removed = 0;

  for (const sub of subs) {
    const res = await push.send(sub, payload);
    if (res.ok) {
      sent += 1;
      await db
        .updateTable("push_subscriptions")
        .set({ last_used_at: now })
        .where("id", "=", sub.id)
        .execute();
    } else if (res.expired) {
      await db.deleteFrom("push_subscriptions").where("id", "=", sub.id).execute();
      removed += 1;
    } else {
      logger.warn("web_push_send_failed", { user_id: userId, error: res.error.slice(0, 300) });
    }
  }

  return { sent, removed };
}
