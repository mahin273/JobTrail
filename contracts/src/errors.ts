import { z } from "zod";

export const ErrorCodeSchema = z.enum([
  "bad_request",
  "validation_failed",
  "unauthorized",
  "token_expired",
  "forbidden",
  "signup_disabled",
  "scope_missing",
  "not_found",
  "duplicate_application",
  "conflict",
  "payload_too_large",
  "unprocessable",
  "rate_limited",
  "internal",
  "unavailable",
]);

export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
    request_id: z.string(),
  }),
});

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
