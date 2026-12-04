import { z } from "zod";
import { ApplicationStatusSchema, UuidSchema } from "./common.js";

export const DateFormatPrefSchema = z.enum(["auto", "YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY"]);
export type DateFormatPref = z.infer<typeof DateFormatPrefSchema>;

export const CsvFieldKeySchema = z.enum([
  "company",
  "title",
  "status",
  "source",
  "job_url",
  "applied_on",
  "location",
  "notes",
  "salary",
]);
export type CsvFieldKey = z.infer<typeof CsvFieldKeySchema>;

export const CsvPreviewRowSchema = z.object({
  row_number: z.number().int(),
  raw: z.record(z.string(), z.string()),
  mapped: z.object({
    company: z.string(),
    title: z.string(),
    status: z.string(),
    mapped_status: ApplicationStatusSchema.nullable(),
    source: z.string(),
    job_url: z.string(),
    applied_on: z.string().nullable(),
    location: z.string(),
    notes: z.string(),
    salary_min: z.number().nullable(),
    salary_max: z.number().nullable(),
  }),
  warnings: z.array(z.string()),
});

export const CsvPreviewResponseSchema = z.object({
  detected_columns: z.array(z.string()),
  suggested_mapping: z.record(z.string(), CsvFieldKeySchema.nullable()),
  unmapped_statuses: z.array(z.string()),
  sample_rows: z.array(CsvPreviewRowSchema),
  total_rows: z.number().int(),
  warnings: z.array(z.string()),
});

export type CsvPreviewResponse = z.infer<typeof CsvPreviewResponseSchema>;

export const CsvCommitRequestSchema = z
  .object({
    csv_text: z.string().min(1).max(5 * 1024 * 1024),
    filename: z.string().trim().max(200).default("import.csv"),
    mapping: z.record(z.string(), CsvFieldKeySchema.nullable()),
    status_map: z.record(z.string(), ApplicationStatusSchema).default({}),
    date_format: DateFormatPrefSchema.default("auto"),
    skip_duplicates: z.boolean().default(true),
  })
  .strict();

export const CsvCommitResponseSchema = z.object({
  batch_id: UuidSchema,
  created: z.number().int(),
  skipped: z.number().int(),
});

export type CsvCommitResponse = z.infer<typeof CsvCommitResponseSchema>;

export const ImportBatchSchema = z.object({
  id: UuidSchema,
  filename: z.string(),
  row_count: z.number().int(),
  created_at: z.string(),
});

export const ImportBatchListResponseSchema = z.object({
  items: z.array(ImportBatchSchema),
});

export const JsonExportSchema = z.object({
  schema_version: z.literal(1),
  exported_at: z.string(),
  user: z.object({
    timezone: z.string(),
    followup_after_days: z.number().int(),
    stale_after_days: z.number().int(),
    digest_hour: z.number().int(),
    digest_enabled: z.boolean(),
  }),
  companies: z.array(z.record(z.string(), z.unknown())),
  applications: z.array(z.record(z.string(), z.unknown())),
  status_events: z.array(z.record(z.string(), z.unknown())),
  notes: z.array(z.record(z.string(), z.unknown())),
  interviews: z.array(z.record(z.string(), z.unknown())),
  reminders: z.array(z.record(z.string(), z.unknown())),
  contacts: z.array(z.record(z.string(), z.unknown())),
  application_contacts: z.array(z.record(z.string(), z.unknown())),
  documents: z.array(z.record(z.string(), z.unknown())),
  tags: z.array(z.record(z.string(), z.unknown())),
  application_tags: z.array(z.record(z.string(), z.unknown())),
});

export type JsonExport = z.infer<typeof JsonExportSchema>;
