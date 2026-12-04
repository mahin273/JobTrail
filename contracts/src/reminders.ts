import { z } from "zod";
import { UuidSchema } from "./common.js";

export const ReminderKindSchema = z.enum([
  "follow_up",
  "interview_prep",
  "interview_upcoming",
  "deadline",
  "custom",
]);

export const ReminderResolutionSchema = z.enum(["completed", "dismissed"]);

export const ReminderSchema = z.object({
  id: UuidSchema,
  application_id: UuidSchema.nullable(),
  interview_id: UuidSchema.nullable(),
  company_name: z.string().nullable().optional(),
  application_title: z.string().nullable().optional(),
  kind: ReminderKindSchema,
  title: z.string(),
  due_at: z.string(),
  done_at: z.string().nullable(),
  resolution: ReminderResolutionSchema.nullable(),
  dispatched_at: z.string().nullable(),
  telegram_sent_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Reminder = z.infer<typeof ReminderSchema>;

export const ReminderListResponseSchema = z.object({
  items: z.array(ReminderSchema),
});

export const CreateReminderRequestSchema = z
  .object({
    application_id: UuidSchema.nullable().optional(),
    kind: ReminderKindSchema.default("custom"),
    title: z.string().trim().min(1).max(200),
    due_at: z.string().datetime({ offset: true }),
  })
  .strict();

export const UpdateReminderRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    due_at: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

export const SnoozeReminderRequestSchema = z
  .object({
    until: z.string().datetime({ offset: true }).optional(),
    preset: z.enum(["1d", "3d", "1w"]).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.until && !v.preset) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["preset"],
        message: "Either until or preset is required",
      });
    }
  });

export const NotificationSchema = z.object({
  id: UuidSchema,
  kind: z.enum(["reminder", "digest", "stale", "system"]),
  title: z.string(),
  body: z.string(),
  application_id: UuidSchema.nullable(),
  reminder_id: UuidSchema.nullable(),
  created_at: z.string(),
  read_at: z.string().nullable(),
});

export type AppNotification = z.infer<typeof NotificationSchema>;

export const NotificationListResponseSchema = z.object({
  items: z.array(NotificationSchema),
  unread_count: z.number().int(),
});

export const TelegramLinkCodeResponseSchema = z.object({
  code: z.string(),
  bot_username: z.string(),
  expires_at: z.string(),
});

export const CronTickResponseSchema = z.object({
  dispatched: z.number().int(),
  telegram_sent: z.number().int(),
  digests: z.number().int(),
  stale_users: z.number().int(),
  cleaned: z.number().int(),
});

export type CronTickResponse = z.infer<typeof CronTickResponseSchema>;
