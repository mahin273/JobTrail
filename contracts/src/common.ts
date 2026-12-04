import { z } from "zod";

/**
 * Validates that a URL uses only http: or https: schemes, rejecting
 * javascript:, data:, file:, etc. (§11.1).
 */
export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const safeUrlSchema = (maxLength = 2048) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .refine((v) => isSafeHttpUrl(v), {
      message: "Must be a valid http or https URL",
    });

export const optionalSafeUrlSchema = (maxLength = 2048) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .refine((v) => v === "" || isSafeHttpUrl(v), {
      message: "Must be empty or a valid http or https URL",
    });

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "ready", "unavailable"]),
  version: z.string(),
  commit: z.string(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const ApplicationStatusSchema = z.enum([
  "wishlist",
  "applied",
  "screening",
  "assessment",
  "interviewing",
  "offer",
  "accepted",
  "rejected",
  "withdrawn",
  "ghosted",
]);

export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;

export const ACTIVE_STATUSES: readonly ApplicationStatus[] = [
  "wishlist",
  "applied",
  "screening",
  "assessment",
  "interviewing",
  "offer",
] as const;

export const CLOSED_STATUSES: readonly ApplicationStatus[] = [
  "accepted",
  "rejected",
  "withdrawn",
  "ghosted",
] as const;

export const WorkModeSchema = z.enum(["onsite", "hybrid", "remote"]);
export type WorkMode = z.infer<typeof WorkModeSchema>;

export const EmploymentTypeSchema = z.enum([
  "full_time",
  "part_time",
  "contract",
  "internship",
  "other",
]);
export type EmploymentType = z.infer<typeof EmploymentTypeSchema>;

export const SalaryPeriodSchema = z.enum(["hour", "month", "year"]);
export type SalaryPeriod = z.infer<typeof SalaryPeriodSchema>;

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD");

export const UuidSchema = z.string().uuid();
