import { z } from "zod";
import {
  ApplicationStatusSchema,
  EmploymentTypeSchema,
  IsoDateSchema,
  optionalSafeUrlSchema,
  SalaryPeriodSchema,
  UuidSchema,
  WorkModeSchema,
} from "./common.js";
import { TagSchema } from "./tags.js";

export const DuplicateMatchSchema = z.object({
  id: UuidSchema,
  reason: z.enum(["same_url", "possible_duplicate"]),
  title: z.string(),
  company: z.string(),
  applied_on: z.string().nullable(),
});

export type DuplicateMatch = z.infer<typeof DuplicateMatchSchema>;

export const ApplicationWarningSchema = z.object({
  code: z.enum(["same_url", "possible_duplicate"]),
  application_id: UuidSchema,
  title: z.string(),
  company: z.string(),
  applied_on: z.string().nullable(),
});

export type ApplicationWarning = z.infer<typeof ApplicationWarningSchema>;

export const NextReminderSummarySchema = z.object({
  id: UuidSchema,
  kind: z.string(),
  title: z.string(),
  due_at: z.string(),
});

export const ApplicationSummarySchema = z.object({
  id: UuidSchema,
  company: z.object({
    id: UuidSchema,
    name: z.string(),
  }),
  company_name_snapshot: z.string(),
  title: z.string(),
  status: ApplicationStatusSchema,
  source: z.string(),
  job_url: z.string(),
  location: z.string(),
  work_mode: WorkModeSchema.nullable(),
  employment_type: EmploymentTypeSchema.nullable(),
  salary_min: z.number().nullable(),
  salary_max: z.number().nullable(),
  salary_currency: z.string().nullable(),
  salary_period: SalaryPeriodSchema.nullable(),
  priority: z.number().int(),
  applied_on: z.string().nullable(),
  deadline_on: z.string().nullable(),
  resume_document_id: UuidSchema.nullable(),
  cover_letter_document_id: UuidSchema.nullable(),
  outcome_reason: z.string(),
  closed_at: z.string().nullable(),
  last_activity_at: z.string(),
  archived_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  tags: z.array(TagSchema),
  next_reminder: NextReminderSummarySchema.nullable(),
});

export type ApplicationSummary = z.infer<typeof ApplicationSummarySchema>;

export const NoteSchema = z.object({
  id: UuidSchema,
  application_id: UuidSchema,
  body: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Note = z.infer<typeof NoteSchema>;

export const TimelineItemSchema = z.object({
  id: z.string(),
  type: z.enum(["status", "activity"]),
  kind: z.string(),
  from_status: z.string().nullable().optional(),
  to_status: z.string().nullable().optional(),
  summary: z.string(),
  note: z.string().optional(),
  occurred_at: z.string(),
});

export type TimelineItem = z.infer<typeof TimelineItemSchema>;

export const ApplicationDetailSchema = ApplicationSummarySchema.extend({
  job_description: z.string(),
  warnings: z.array(ApplicationWarningSchema).optional(),
  resume_document: z
    .object({
      id: UuidSchema,
      label: z.string(),
      url: z.string(),
      has_file: z.boolean().optional(),
      file_name: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  cover_letter_document: z
    .object({
      id: UuidSchema,
      label: z.string(),
      url: z.string(),
      has_file: z.boolean().optional(),
      file_name: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  contacts: z
    .array(
      z.object({
        id: UuidSchema,
        name: z.string(),
        role_title: z.string(),
        email: z.string().nullable(),
        relationship: z.string(),
      }),
    )
    .optional(),
  events: z.array(TimelineItemSchema).optional(),
  notes: z.array(NoteSchema).optional(),
  interviews: z.array(z.record(z.string(), z.unknown())).optional(),
  reminders: z.array(z.record(z.string(), z.unknown())).optional(),
});

export type ApplicationDetail = z.infer<typeof ApplicationDetailSchema>;

const ApplicationBaseFields = {
  company: z.string().trim().min(1).max(200).optional(),
  company_id: UuidSchema.optional(),
  title: z.string().trim().min(1).max(200),
  status: ApplicationStatusSchema.default("applied"),
  source: z.string().trim().min(1).max(40).default("other"),
  job_url: optionalSafeUrlSchema().default(""),
  location: z.string().trim().max(200).default(""),
  work_mode: WorkModeSchema.nullable().optional(),
  employment_type: EmploymentTypeSchema.nullable().optional(),
  salary_min: z.number().nonnegative().max(1_000_000_000).nullable().optional(),
  salary_max: z.number().nonnegative().max(1_000_000_000).nullable().optional(),
  salary_currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, "Must be a 3-letter currency code")
    .transform((s) => s.toUpperCase())
    .nullable()
    .optional(),
  salary_period: SalaryPeriodSchema.nullable().optional(),
  priority: z.number().int().min(1).max(3).default(2),
  applied_on: IsoDateSchema.nullable().optional(),
  deadline_on: IsoDateSchema.nullable().optional(),
  job_description: z.string().max(60000).default(""),
  resume_document_id: UuidSchema.nullable().optional(),
  cover_letter_document_id: UuidSchema.nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
};

export const CreateApplicationRequestSchema = z
  .object(ApplicationBaseFields)
  .strict()
  .superRefine((val, ctx) => {
    if (!val.company && !val.company_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["company"],
        message: "company or company_id is required",
      });
    }
    if (
      val.salary_min != null &&
      val.salary_max != null &&
      val.salary_min > val.salary_max
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["salary_max"],
        message: "must be >= salary_min",
      });
    }
  });

export const UpdateApplicationRequestSchema = z
  .object({
    company_id: UuidSchema.optional(),
    title: z.string().trim().min(1).max(200).optional(),
    source: z.string().trim().min(1).max(40).optional(),
    job_url: optionalSafeUrlSchema().optional(),
    location: z.string().trim().max(200).optional(),
    work_mode: WorkModeSchema.nullable().optional(),
    employment_type: EmploymentTypeSchema.nullable().optional(),
    salary_min: z.number().nonnegative().max(1_000_000_000).nullable().optional(),
    salary_max: z.number().nonnegative().max(1_000_000_000).nullable().optional(),
    salary_currency: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/, "Must be a 3-letter currency code")
      .transform((s) => s.toUpperCase())
      .nullable()
      .optional(),
    salary_period: SalaryPeriodSchema.nullable().optional(),
    priority: z.number().int().min(1).max(3).optional(),
    applied_on: IsoDateSchema.nullable().optional(),
    deadline_on: IsoDateSchema.nullable().optional(),
    job_description: z.string().max(60000).optional(),
    resume_document_id: UuidSchema.nullable().optional(),
    cover_letter_document_id: UuidSchema.nullable().optional(),
    outcome_reason: z.string().max(500).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (
      val.salary_min != null &&
      val.salary_max != null &&
      val.salary_min > val.salary_max
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["salary_max"],
        message: "must be >= salary_min",
      });
    }
  });

export const ChangeStatusRequestSchema = z
  .object({
    to: ApplicationStatusSchema,
    occurred_at: z.string().datetime({ offset: true }).optional(),
    note: z.string().max(1000).default(""),
    outcome_reason: z.string().max(500).optional(),
  })
  .strict();

export const BulkApplicationsRequestSchema = z
  .object({
    ids: z.array(UuidSchema).min(1).max(200),
    action: z.enum(["archive", "unarchive", "status", "add_tag", "remove_tag"]),
    payload: z
      .object({
        status: ApplicationStatusSchema.optional(),
        tag: z.string().trim().min(1).max(40).optional(),
        tag_id: UuidSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const ReplaceTagsRequestSchema = z
  .object({
    tag_ids: z.array(UuidSchema).max(30).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  })
  .strict();

export const CreateNoteRequestSchema = z
  .object({
    body: z.string().trim().min(1).max(10000),
  })
  .strict();

export const UpdateNoteRequestSchema = z
  .object({
    body: z.string().trim().min(1).max(10000),
  })
  .strict();

export const ApplicationListResponseSchema = z.object({
  items: z.array(ApplicationSummarySchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const DuplicateCheckResponseSchema = z.object({
  matches: z.array(DuplicateMatchSchema),
});

export const TimelineResponseSchema = z.object({
  items: z.array(TimelineItemSchema),
});

export const BulkResultResponseSchema = z.object({
  updated: z.number().int(),
});

export const CaptureApplicationRequestSchema = z
  .object({
    ...ApplicationBaseFields,
    status: ApplicationStatusSchema.default("wishlist"),
    force: z.boolean().default(false),
    html_snippet: z.string().max(100000).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (!val.company && !val.company_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["company"],
        message: "company or company_id is required",
      });
    }
    if (
      val.salary_min != null &&
      val.salary_max != null &&
      val.salary_min > val.salary_max
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["salary_max"],
        message: "must be >= salary_min",
      });
    }
  });
