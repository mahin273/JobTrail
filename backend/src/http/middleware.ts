import crypto from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { timeout } from "hono/timeout";
import type { Logger } from "../logger/logger.js";
import { AppError, formatErrorEnvelope } from "./errors.js";

export type AppVariables = {
  requestId: string;
  userId?: string;
};

export function requestIdMiddleware(): MiddlewareHandler<{ Variables: AppVariables }> {
  return async (c, next) => {
    const incoming = c.req.header("X-Request-Id");
    const requestId =
      incoming && /^[A-Za-z0-9_-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);
    await next();
  };
}

export function securityHeadersMiddleware(isProd: boolean): MiddlewareHandler {
  return async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    c.header("Cross-Origin-Opener-Policy", "same-origin");
    c.header("X-Frame-Options", "DENY");
    if (isProd) {
      c.header("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
    }
  };
}

export function requestLoggerMiddleware(
  logger: Logger,
): MiddlewareHandler<{ Variables: AppVariables }> {
  return async (c, next) => {
    const start = Date.now();
    await next();
    const durationMs = Date.now() - start;
    const contentLength = c.res.headers.get("content-length");
    logger.info("http_request", {
      request_id: c.get("requestId"),
      user_id: c.get("userId"),
      method: c.req.method,
      path: c.req.routePath || c.req.path,
      status: c.res.status,
      duration_ms: durationMs,
      bytes: contentLength ? Number(contentLength) : undefined,
    });
  };
}

export function createBodyLimitMiddleware() {
  const defaultLimit = bodyLimit({
    maxSize: 256 * 1024,
    onError: (c) => {
      const reqId = (c as Context<{ Variables: AppVariables }>).get("requestId") ?? "unknown";
      return c.json(
        formatErrorEnvelope("payload_too_large", "Request body exceeds 256 KB limit.", reqId),
        413,
      );
    },
  });

  const importLimit = bodyLimit({
    maxSize: 5 * 1024 * 1024,
    onError: (c) => {
      const reqId = (c as Context<{ Variables: AppVariables }>).get("requestId") ?? "unknown";
      return c.json(
        formatErrorEnvelope("payload_too_large", "Import payload exceeds 5 MB limit.", reqId),
        413,
      );
    },
  });

  return async (c: Context<{ Variables: AppVariables }>, next: () => Promise<void>) => {
    if (c.req.path.startsWith("/api/v1/import/")) {
      return importLimit(c, next);
    }
    return defaultLimit(c, next);
  };
}

export function requestTimeoutMiddleware(ms = 10_000): MiddlewareHandler {
  return timeout(ms, (c) => {
    const reqId = (c as Context<{ Variables: AppVariables }>).get("requestId") ?? "unknown";
    return new HTTPException(503, {
      res: c.json(formatErrorEnvelope("unavailable", "Request timed out.", reqId), 503),
    });
  });
}

export function createErrorHandler(logger: Logger) {
  return (err: Error, c: Context<{ Variables: AppVariables }>) => {
    const requestId = c.get("requestId") ?? "unknown";
    if (err instanceof AppError) {
      if (err.retryAfter !== undefined) {
        c.header("Retry-After", String(err.retryAfter));
      }
      return c.json(
        formatErrorEnvelope(err.code, err.message, requestId, err.fields),
        err.status,
      );
    }

    if (err.name === "SyntaxError") {
      return c.json(
        formatErrorEnvelope("bad_request", "Malformed JSON request body.", requestId),
        400,
      );
    }

    logger.error("unhandled_error", {
      request_id: requestId,
      user_id: c.get("userId"),
      method: c.req.method,
      path: c.req.path,
      error_name: err.name,
      error_message: err.message,
    });
    return c.json(
      formatErrorEnvelope("internal", "An internal error occurred.", requestId),
      500,
    );
  };
}
