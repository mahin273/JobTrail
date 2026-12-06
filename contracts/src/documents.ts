import { z } from "zod";
import { optionalSafeUrlSchema, UuidSchema } from "./common.js";

export const MAX_DOCUMENT_UPLOAD_BYTES = 10 * 1024 * 1024;

export const DocumentKindSchema = z.enum([
  "resume",
  "cover_letter",
  "portfolio",
  "certificate",
  "other",
]);

export const DocumentSchema = z.object({
  id: UuidSchema,
  kind: DocumentKindSchema,
  label: z.string(),
  url: z.string(),
  has_file: z.boolean().default(false),
  file_name: z.string().nullable().default(null),
  mime_type: z.string().nullable().default(null),
  size_bytes: z.number().int().nullable().default(null),
  version_note: z.string(),
  is_default: z.boolean(),
  archived_at: z.string().nullable(),
  created_at: z.string(),
});

export type DocumentLink = z.infer<typeof DocumentSchema>;

export const CreateDocumentRequestSchema = z
  .object({
    kind: DocumentKindSchema.default("resume"),
    label: z.string().trim().min(1).max(120),
    url: optionalSafeUrlSchema().default(""),
    version_note: z.string().max(500).default(""),
    is_default: z.boolean().default(false),
  })
  .strict();

export const UpdateDocumentRequestSchema = z
  .object({
    kind: DocumentKindSchema.optional(),
    label: z.string().trim().min(1).max(120).optional(),
    url: optionalSafeUrlSchema().optional(),
    version_note: z.string().max(500).optional(),
    is_default: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .strict();

export const DocumentUploadUrlRequestSchema = z
  .object({
    kind: DocumentKindSchema.default("resume"),
    label: z.string().trim().min(1).max(120),
    file_name: z.string().trim().min(1).max(200),
    content_type: z.literal("application/pdf"),
    size_bytes: z.number().int().min(1).max(MAX_DOCUMENT_UPLOAD_BYTES),
    version_note: z.string().max(500).default(""),
  })
  .strict();

export const DocumentUploadUrlResponseSchema = z.object({
  document_id: UuidSchema,
  upload_url: z.string().url(),
  expires_in: z.number().int(),
});

export const ConfirmDocumentUploadRequestSchema = z
  .object({
    is_default: z.boolean().optional(),
  })
  .strict();

export const DocumentDownloadUrlResponseSchema = z.object({
  url: z.string().url(),
  expires_in: z.number().int(),
  file_name: z.string().nullable(),
});

export const DocumentListResponseSchema = z.object({
  items: z.array(DocumentSchema),
  storage_enabled: z.boolean().optional(),
});
