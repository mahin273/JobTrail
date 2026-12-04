import { execFileSync } from "node:child_process";
import path from "node:path";

export default function globalSetup() {
  const dbUrl = process.env.E2E_DATABASE_URL;
  if (!dbUrl) {
    throw new Error("E2E_DATABASE_URL is not set");
  }

  const cliPath = path.resolve(import.meta.dirname, "../../backend/dist/cli.js");
  const email = `e2e-${Date.now()}@jobtrail.local`;
  const password = "E2ETestUser!Pass2026";

  const cliEnv = {
    ...process.env,
    APP_ENV: "local",
    DATABASE_URL: dbUrl,
    MIGRATE_DATABASE_URL: dbUrl,
    ARGON2_MEMORY_KIB: "4096",
    ARGON2_TIME: "1",
    ARGON2_PARALLELISM: "1",
  };

  execFileSync("node", [cliPath, "migrate"], { env: cliEnv, stdio: "inherit" });
  execFileSync(
    "node",
    [cliPath, "create-user", "--email", email, "--password", password, "--name", "E2E Tester"],
    { env: cliEnv, stdio: "inherit" },
  );

  process.env.E2E_USER_EMAIL = email;
  process.env.E2E_USER_PASSWORD = password;
}
