import { defineConfig, chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

function loadRootEnv(): Record<string, string> {
  const envPath = path.resolve(import.meta.dirname, "../.env");
  const out: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return out;
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

const fileEnv = loadRootEnv();
const dbUrl =
  process.env.TEST_DATABASE_URL ||
  fileEnv.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  fileEnv.DATABASE_URL ||
  "postgres://postgres:postgres@localhost:5432/jobtrail_test?sslmode=disable";

process.env.E2E_DATABASE_URL = dbUrl;

function resolveExecutablePath(): string | undefined {
  const defaultPath = chromium.executablePath();
  if (fs.existsSync(defaultPath)) return undefined;
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  return candidates.find((p): p is string => Boolean(p && fs.existsSync(p)));
}

const executablePath = resolveExecutablePath();

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "on-first-retry",
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: [
    {
      command: "node ../backend/dist/server.js",
      url: "http://127.0.0.1:8080/healthz",
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        APP_ENV: "local",
        PORT: "8080",
        AUTO_MIGRATE: "false",
        COOKIE_SECURE: "false",
        ALLOW_SIGNUP: "false",
        DATABASE_URL: dbUrl,
        MIGRATE_DATABASE_URL: dbUrl,
        PUBLIC_BASE_URL: "http://127.0.0.1:4173",
        API_ORIGIN: "http://127.0.0.1:8080",
        JWT_SECRET:
          process.env.JWT_SECRET ||
          fileEnv.JWT_SECRET ||
          "e2e-test-jwt-secret-must-be-at-least-32-chars",
        CRON_SECRET:
          process.env.CRON_SECRET ||
          fileEnv.CRON_SECRET ||
          "e2e-test-cron-secret-must-be-at-least-32-chars",
        ARGON2_MEMORY_KIB: "4096",
        ARGON2_TIME: "1",
        ARGON2_PARALLELISM: "1",
      },
    },
    {
      command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
      url: "http://127.0.0.1:4173/login",
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
