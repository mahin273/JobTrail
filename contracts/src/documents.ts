import { z } from "zod";
import { optionalSafeUrlSchema, UuidSchema } from "./common.js";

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

export const DocumentListResponseSchema = z.object({
  items: z.array(DocumentSchema),
});
