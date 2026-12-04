import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;

const MIGRATION_LOCK_ID = 827391042;

export function parseMigrationUp(sqlContent: string): string {
  const upMarker = "-- migrate:up";
  const downMarker = "-- migrate:down";
  const upIdx = sqlContent.indexOf(upMarker);
  if (upIdx === -1) {
    throw new Error("Migration file missing '-- migrate:up' marker");
  }
  const afterUp = sqlContent.slice(upIdx + upMarker.length);
  const downIdx = afterUp.indexOf(downMarker);
  return (downIdx === -1 ? afterUp : afterUp.slice(0, downIdx)).trim();
}

export async function resolveMigrationsDir(customDir?: string): Promise<string> {
  if (customDir) return customDir;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, "../../migrations"),
    path.resolve(here, "../migrations"),
    path.resolve(process.cwd(), "migrations"),
    path.resolve(process.cwd(), "backend/migrations"),
  ];
  for (const dir of candidates) {
    try {
      const stat = await fs.stat(dir);
      if (stat.isDirectory()) return dir;
    } catch {
      // continue searching
    }
  }
  throw new Error(`Could not locate migrations directory. Tried: ${candidates.join(", ")}`);
}

export async function runMigrations(
  directConnectionString: string,
  migrationsDir?: string,
): Promise<{ applied: string[] }> {
  const dir = await resolveMigrationsDir(migrationsDir);
  const files = (await fs.readdir(dir))
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const client = new Client({
    connectionString: directConnectionString,
    connectionTimeoutMillis: 10_000,
  });
  await client.connect();

  const applied: string[] = [];
  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const existing = await client.query<{ version: string }>(
      "SELECT version FROM schema_migrations",
    );
    const doneSet = new Set(existing.rows.map((r) => r.version));

    for (const file of files) {
      const version = file.replace(/\.sql$/, "");
      if (doneSet.has(version)) continue;

      const raw = await fs.readFile(path.join(dir, file), "utf8");
      const upSql = parseMigrationUp(raw);
      if (!upSql) continue;

      await client.query("BEGIN");
      try {
        await client.query(upSql);
        await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [version]);
        await client.query("COMMIT");
        applied.push(version);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]).catch(() => {});
    await client.end();
  }

  return { applied };
}
