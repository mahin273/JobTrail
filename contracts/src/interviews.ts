import { z } from "zod";
import { UuidSchema } from "./common.js";

export const InterviewKindSchema = z.enum([
  "recruiter_screen",
  "online_assessment",
  "technical",
  "take_home",
  "behavioral",
  "hr",
  "onsite",
  "final",
  "assignment_deadline",
  "other",
]);

export const InterviewModeSchema = z.enum(["phone", "video", "onsite"]);

export const InterviewStatusSchema = z.enum([
  "scheduled",
  "completed",
  "cancelled",
  "no_show",
  "rescheduled",
]);

export const InterviewOutcomeSchema = z.enum(["pending", "passed", "failed", "unknown"]);

const safeLocationOrLinkSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (v) => !/^(javascript|data|file|vbscript):/i.test(v),
    "Unsafe URL scheme is not allowed",
  );

export const InterviewSchema = z.object({
  id: UuidSchema,
  application_id: UuidSchema,
  company_name: z.string().optional(),
  application_title: z.string().optional(),
  round_no: z.number().int(),
  kind: InterviewKindSchema,
  scheduled_at: z.string(),
  timezone: z.string(),
  duration_min: z.number().int(),
  mode: InterviewModeSchema.nullable(),
  location_or_link: z.string(),
  contact_id: UuidSchema.nullable(),
  contact_name: z.string().nullable().optional(),
  status: InterviewStatusSchema,
  outcome: InterviewOutcomeSchema,
  prep_notes: z.string(),
  feedback_notes: z.string(),
  suggest_status_interviewing: z.boolean().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Interview = z.infer<typeof InterviewSchema>;

export const CreateInterviewRequestSchema = z
  .object({
    round_no: z.number().int().min(1).max(20).default(1),
    kind: InterviewKindSchema.default("other"),
    scheduled_at: z.string().datetime({ offset: true }),
    timezone: z.string().trim().min(1).max(64).default("UTC"),
    duration_min: z.number().int().min(5).max(600).default(60),
    mode: InterviewModeSchema.nullable().optional(),
    location_or_link: safeLocationOrLinkSchema.default(""),
    contact_id: UuidSchema.nullable().optional(),
    prep_notes: z.string().max(10000).default(""),
  })
  .strict();

export const UpdateInterviewRequestSchema = z
  .object({
    round_no: z.number().int().min(1).max(20).optional(),
    kind: InterviewKindSchema.optional(),
    scheduled_at: z.string().datetime({ offset: true }).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    duration_min: z.number().int().min(5).max(600).optional(),
    mode: InterviewModeSchema.nullable().optional(),
    location_or_link: safeLocationOrLinkSchema.optional(),
    contact_id: UuidSchema.nullable().optional(),
    status: InterviewStatusSchema.optional(),
    outcome: InterviewOutcomeSchema.optional(),
    prep_notes: z.string().max(10000).optional(),
    feedback_notes: z.string().max(10000).optional(),
  })
  .strict();

export const InterviewListResponseSchema = z.object({
  items: z.array(InterviewSchema),
});
