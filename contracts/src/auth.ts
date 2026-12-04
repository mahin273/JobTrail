import { z } from "zod";
import { UuidSchema } from "./common.js";

export const EmailSchema = z.string().trim().email().max(254).transform((s) => s.toLowerCase());
export const PasswordSchema = z.string().min(10, "Password must be at least 10 characters").max(128);

export const RegisterRequestSchema = z
  .object({
    email: EmailSchema,
    password: PasswordSchema,
    display_name: z.string().trim().max(120).optional(),
    timezone: z.string().trim().max(64).optional(),
  })
  .strict();

export const LoginRequestSchema = z
  .object({
    email: EmailSchema,
    password: z.string().min(1).max(128),
  })
  .strict();

export const UserProfileSchema = z.object({
  id: UuidSchema,
  email: z.string(),
  display_name: z.string(),
  timezone: z.string(),
  followup_after_days: z.number().int(),
  stale_after_days: z.number().int(),
  digest_hour: z.number().int(),
  digest_enabled: z.boolean(),
  telegram_linked: z.boolean().optional(),
  auth_provider: z.enum(["local", "neon"]).optional(),
  created_at: z.string(),
});

export const AuthConfigResponseSchema = z.object({
  allow_signup: z.boolean(),
  neon_auth_enabled: z.boolean(),
  neon_auth_url: z.string().nullable(),
});

export type AuthConfigResponse = z.infer<typeof AuthConfigResponseSchema>;

export type UserProfile = z.infer<typeof UserProfileSchema>;

export const AuthTokenResponseSchema = z.object({
  access_token: z.string(),
  expires_in: z.number().int(),
  user: UserProfileSchema,
});

export type AuthTokenResponse = z.infer<typeof AuthTokenResponseSchema>;

export const UpdateMeRequestSchema = z
  .object({
    display_name: z.string().trim().max(120).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    followup_after_days: z.number().int().min(1).max(60).optional(),
    stale_after_days: z.number().int().min(7).max(180).optional(),
    digest_hour: z.number().int().min(0).max(23).optional(),
    digest_enabled: z.boolean().optional(),
  })
  .strict();

export const ChangePasswordRequestSchema = z
  .object({
    current_password: z.string().min(1).max(128),
    new_password: PasswordSchema,
  })
  .strict();

export const DeleteAccountRequestSchema = z
  .object({
    confirm_email: EmailSchema,
  })
  .strict();

export const UsageResponseSchema = z.object({
  applications: z.number().int(),
  companies: z.number().int(),
  contacts: z.number().int(),
  documents: z.number().int(),
  interviews: z.number().int(),
  reminders: z.number().int(),
  notifications: z.number().int(),
  estimated_bytes: z.number().int(),
  storage_limit_bytes: z.number().int(),
  usage_ratio: z.number(),
  warning: z.boolean(),
});

export type UsageResponse = z.infer<typeof UsageResponseSchema>;

export const CalendarRotateResponseSchema = z.object({
  calendar_url: z.string().url(),
});

export const ApiTokenScopeSchema = z.enum(["capture"]);

export const CreateApiTokenRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    scopes: z.array(ApiTokenScopeSchema).min(1).default(["capture"]),
    expires_in_days: z.number().int().min(1).max(365).nullable().optional(),
  })
  .strict();

export const ApiTokenSchema = z.object({
  id: UuidSchema,
  name: z.string(),
  scopes: z.array(z.string()),
  last_used_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  created_at: z.string(),
});

export const CreateApiTokenResponseSchema = ApiTokenSchema.extend({
  token: z.string(),
});

export const ApiTokenListResponseSchema = z.object({
  items: z.array(ApiTokenSchema),
});

export const OkResponseSchema = z.object({
  ok: z.literal(true),
});
