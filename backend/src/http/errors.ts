import type { ErrorCode } from "@jobtrail/contracts";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class AppError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ErrorCode;
  readonly fields?: Record<string, string>;
  readonly retryAfter?: number;

  constructor(
    status: ContentfulStatusCode,
    code: ErrorCode,
    message: string,
    opts?: { fields?: Record<string, string>; retryAfter?: number; cause?: unknown },
  ) {
    super(message, { cause: opts?.cause });
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.fields = opts?.fields;
    this.retryAfter = opts?.retryAfter;
  }
}

export function formatErrorEnvelope(
  code: ErrorCode,
  message: string,
  requestId: string,
  fields?: Record<string, string>,
) {
  return {
    error: {
      code,
      message,
      ...(fields && Object.keys(fields).length > 0 ? { fields } : {}),
      request_id: requestId,
    },
  };
}
