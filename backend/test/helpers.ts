import type { Kysely } from "kysely";
import { createApp } from "../src/app.js";
import { FakeClock } from "../src/clock/clock.js";
import { parseEnv, type Env } from "../src/config/env.js";
import { runMigrations } from "../src/db/migrate.js";
import { createDb, createPool } from "../src/db/pool.js";
import type { DB } from "../src/db/types.js";
import { createLogger } from "../src/logger/logger.js";
import { InMemoryRateLimiter } from "../src/ratelimit/limiter.js";

export const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  "postgres://jobtrail:jobtrail@localhost:54329/jobtrail_test?sslmode=disable";

export function makeTestEnv(overrides: Partial<Record<string, string>> = {}): Env {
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
    ARGON2_MEMORY_KIB: "8192",
    ARGON2_TIME: "1",
    ARGON2_PARALLELISM: "1",
    ALLOW_SIGNUP: "true",
    LOG_LEVEL: "error",
    GIT_COMMIT: "testsha",
    ...overrides,
  });
}

export async function createTestHarness(envOverrides: Partial<Record<string, string>> = {}) {
  await runMigrations(testDbUrl);
  const pool = createPool(testDbUrl, 4);
  const db = createDb(pool);
  const clock = new FakeClock("2026-12-04T09:00:00Z");
  const env = makeTestEnv(envOverrides);
  const limiter = new InMemoryRateLimiter(clock);
  const app = createApp({
    db,
    env,
    clock,
    logger: createLogger("error"),
    limiter,
  });

  return { db, env, clock, limiter, app };
}

export async function resetDatabase(db: Kysely<DB>) {
  await db.deleteFrom("applications").execute();
  await db.deleteFrom("users").execute();
}

export function extractCookie(res: Response, name: string): string | undefined {
  const setCookieHeader = res.headers.getSetCookie?.() ?? [];
  for (const raw of setCookieHeader) {
    const firstPart = raw.split(";")[0];
    if (!firstPart) continue;
    const eqIdx = firstPart.indexOf("=");
    if (eqIdx === -1) continue;
    const k = firstPart.slice(0, eqIdx).trim();
    const v = firstPart.slice(eqIdx + 1).trim();
    if (k === name && v.length > 0) return v;
  }
  return undefined;
}

export async function createAndLoginUser(
  app: ReturnType<typeof createApp>,
  email: string,
  password = "strong-test-password-99",
) {
  const regRes = await app.request("/api/v1/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, display_name: email.split("@")[0] }),
  });
  if (regRes.status !== 201) {
    throw new Error(`Register failed (${regRes.status}): ${await regRes.text()}`);
  }
  const body = (await regRes.json()) as {
    access_token: string;
    user: { id: string; email: string };
  };
  const refreshCookie = extractCookie(regRes, "jt_refresh");
  return {
    accessToken: body.access_token,
    user: body.user,
    refreshCookie,
  };
}
