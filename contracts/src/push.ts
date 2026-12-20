import { z } from "zod";
import { safeUrlSchema } from "./common.js";

export const PushConfigResponseSchema = z.object({
  enabled: z.boolean(),
  public_key: z.string().nullable(),
  subscribed_count: z.number().int().min(0),
});

export type PushConfigResponse = z.infer<typeof PushConfigResponseSchema>;

export const PushSubscribeRequestSchema = z
  .object({
    endpoint: safeUrlSchema(2048),
    keys: z
      .object({
        p256dh: z.string().trim().min(16).max(512),
        auth: z.string().trim().min(8).max(256),
      })
      .strict(),
  })
  .strict();

export const PushUnsubscribeRequestSchema = z
  .object({
    endpoint: safeUrlSchema(2048),
  })
  .strict();
