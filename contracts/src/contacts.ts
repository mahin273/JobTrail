import { z } from "zod";
import { IsoDateSchema, optionalSafeUrlSchema, UuidSchema } from "./common.js";

export const ContactRelationshipSchema = z.enum([
  "recruiter",
  "hiring_manager",
  "referrer",
  "interviewer",
  "other",
]);

export const ContactSchema = z.object({
  id: UuidSchema,
  company_id: UuidSchema.nullable(),
  company_name: z.string().nullable().optional(),
  name: z.string(),
  role_title: z.string(),
  email: z.string().nullable(),
  phone: z.string(),
  linkedin_url: z.string(),
  notes: z.string(),
  last_contacted_on: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Contact = z.infer<typeof ContactSchema>;

export const CreateContactRequestSchema = z
  .object({
    company_id: UuidSchema.nullable().optional(),
    name: z.string().trim().min(1).max(150),
    role_title: z.string().trim().max(150).default(""),
    email: z.string().trim().email().max(254).nullable().optional(),
    phone: z.string().trim().max(40).default(""),
    linkedin_url: optionalSafeUrlSchema().default(""),
    notes: z.string().max(10000).default(""),
    last_contacted_on: IsoDateSchema.nullable().optional(),
  })
  .strict();

export const UpdateContactRequestSchema = z
  .object({
    company_id: UuidSchema.nullable().optional(),
    name: z.string().trim().min(1).max(150).optional(),
    role_title: z.string().trim().max(150).optional(),
    email: z.string().trim().email().max(254).nullable().optional(),
    phone: z.string().trim().max(40).optional(),
    linkedin_url: optionalSafeUrlSchema().optional(),
    notes: z.string().max(10000).optional(),
    last_contacted_on: IsoDateSchema.nullable().optional(),
  })
  .strict();

export const ContactListResponseSchema = z.object({
  items: z.array(ContactSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const ReplaceApplicationContactsRequestSchema = z
  .object({
    contacts: z
      .array(
        z
          .object({
            contact_id: UuidSchema,
            relationship: ContactRelationshipSchema.default("other"),
          })
          .strict(),
      )
      .max(50),
  })
  .strict();
