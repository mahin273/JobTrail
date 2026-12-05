import { z } from "zod";
import { optionalSafeUrlSchema, UuidSchema } from "./common.js";

export const CompanySchema = z.object({
  id: UuidSchema,
  name: z.string(),
  website: z.string(),
  careers_url: z.string(),
  location: z.string(),
  notes: z.string(),
  application_count: z.number().int().optional(),
  archived_application_count: z.number().int().optional(),
  contact_count: z.number().int().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Company = z.infer<typeof CompanySchema>;

export const CreateCompanyRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    website: optionalSafeUrlSchema().default(""),
    careers_url: optionalSafeUrlSchema().default(""),
    location: z.string().trim().max(200).default(""),
    notes: z.string().max(10000).default(""),
  })
  .strict();

export const UpdateCompanyRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    website: optionalSafeUrlSchema().optional(),
    careers_url: optionalSafeUrlSchema().optional(),
    location: z.string().trim().max(200).optional(),
    notes: z.string().max(10000).optional(),
  })
  .strict();

export const CompanyListResponseSchema = z.object({
  items: z.array(CompanySchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
