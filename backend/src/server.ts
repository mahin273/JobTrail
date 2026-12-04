import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";
import { runMigrations } from "./db/migrate.js";
import { createDb, createPool } from "./db/pool.js";
import { createLogger } from "./logger/logger.js";

async function main() {
  const env = parseEnv();
  const logger = createLogger(env.LOG_LEVEL);

  if (env.AUTO_MIGRATE) {
    logger.info("running_startup_migrations");
    const { applied } = await runMigrations(env.MIGRATE_DATABASE_URL);
    logger.info("startup_migrations_complete", { applied_count: applied.length });
  }

  const pool = createPool(env.DATABASE_URL, env.DB_MAX_CONNS);
  const db = createDb(pool);
  const app = createApp({ db, env, logger });

  const server = serve({
    fetch: app.fetch,
    port: env.PORT,
  });

  logger.info("server_listening", { port: env.PORT, env: env.APP_ENV });

  const shutdown = async (signal: string) => {
    logger.info("shutdown_started", { signal });
    server.close();
    await db.destroy();
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  console.error(JSON.stringify({ ts: new Date().toISOString(), level: "error", msg: "fatal_boot_error", error: String(err) }));
  process.exit(1);
});
