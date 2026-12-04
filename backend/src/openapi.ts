import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import type { Kysely } from "kysely";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";
import type { DB } from "./db/types.js";

async function generateOpenApi() {
  const env = parseEnv({
    ...process.env,
    DATABASE_URL: process.env.DATABASE_URL || "postgres://unused:unused@localhost:5432/unused",
    JWT_SECRET:
      process.env.JWT_SECRET || "openapi-generator-placeholder-secret-32chars",
    CRON_SECRET:
      process.env.CRON_SECRET || "openapi-generator-placeholder-cron-32chars",
  });

  const app = createApp({
    db: {} as Kysely<DB>,
    env,
  });

  const doc = app.getOpenAPIDocument({
    openapi: "3.1.0",
    info: {
      title: "JobTrail API",
      version: "0.1.0",
      description: "Personal job-application tracking platform API.",
    },
  });

  const outPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../openapi.yaml",
  );
  await fs.writeFile(outPath, stringify(doc), "utf8");
  console.log(`Generated ${outPath}`);
}

generateOpenApi().catch((err) => {
  console.error(err);
  process.exit(1);
});
