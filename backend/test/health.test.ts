import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ErrorResponse } from "@jobtrail/contracts";
import type { Kysely } from "kysely";
import { createApp } from "../src/app.js";
import { parseEnv, type Env } from "../src/config/env.js";
import { runMigrations } from "../src/db/migrate.js";
import { createDb, createPool } from "../src/db/pool.js";
import type { DB } from "../src/db/types.js";
import { createLogger } from "../src/logger/logger.js";

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  "postgres://jobtrail:jobtrail@localhost:54329/jobtrail_test?sslmode=disable";

function makeTestEnv(overrides: Partial<Record<string, string>> = {}): Env {
  return parseEnv({
    APP_ENV: "test",
    PORT: "8080",
    PUBLIC_BASE_URL: "http://localhost:5173",
    API_ORIGIN: "http://localhost:8080",
    DATABASE_URL: testDbUrl,
    MIGRATE_DATABASE_URL: testDbUrl,
    AUTO_MIGRATE: "false",
    JWT_SECRET: "test-jwt-secret-that-is-at-least-32-chars",
    CRON_SECRET: "test-cron-secret-that-is-at-least-32-chars",
    LOG_LEVEL: "error",
    GIT_COMMIT: "testsha",
    ...overrides,
  });
}

describe("Operational endpoints and middleware", () => {
  let db: Kysely<DB>;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    const pool = createPool(testDbUrl, 2);
    db = createDb(pool);
    app = createApp({ db, env: makeTestEnv(), logger: createLogger("error") });
  });

  afterAll(async () => {
    await db.destroy();
  });

  it("GET /healthz and /api/v1/healthz return 200 with security headers and X-Request-Id", async () => {
    for (const path of ["/healthz", "/api/v1/healthz"]) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("X-Request-Id")).toBeTruthy();
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
      const body = await res.json();
      expect(body).toEqual({ status: "ok", version: "0.1.0", commit: "testsha" });
    }
  });

  it("GET /readyz and /api/v1/readyz return 200 when DB is reachable", async () => {
    for (const path of ["/readyz", "/api/v1/readyz"]) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual({ status: "ready", version: "0.1.0", commit: "testsha" });
    }
  });

  it("GET /readyz returns 503 unavailable when DB fails", async () => {
    const brokenDb = {
      getExecutor: () => {
        throw new Error("DB down");
      },
    } as unknown as Kysely<DB>;
    const brokenApp = createApp({
      db: brokenDb,
      env: makeTestEnv(),
      logger: createLogger("error"),
    });
    const res = await brokenApp.request("/readyz");
    expect(res.status).toBe(503);
    const body = (await res.json()) as ErrorResponse;
    expect(body.error.code).toBe("unavailable");
    expect(body.error.request_id).toBeTruthy();
  });

  it("returns standardized 404 envelope for unknown routes", async () => {
    const res = await app.request("/api/v1/does-not-exist", {
      headers: { "X-Request-Id": "req_12345678" },
    });
    expect(res.status).toBe(404);
    expect(res.headers.get("X-Request-Id")).toBe("req_12345678");
    const body = await res.json();
    expect(body).toEqual({
      error: {
        code: "not_found",
        message: "Route not found.",
        request_id: "req_12345678",
      },
    });
  });

  it("parseEnv fails fast when required secrets are missing or too short", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: testDbUrl,
        JWT_SECRET: "short",
        CRON_SECRET: "also-short",
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});
