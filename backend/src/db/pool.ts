import { Kysely, PostgresDialect, type Transaction } from "kysely";
import pg from "pg";
import type { DB } from "./types.js";

const { Pool, types } = pg;

// Return PostgreSQL `date` (OID 1082) as verbatim YYYY-MM-DD strings instead of local-TZ JS Dates
types.setTypeParser(1082, (val: string) => val);

export function createPool(connectionString: string, maxConns = 5): pg.Pool {
  const pool = new Pool({
    connectionString,
    max: maxConns,
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 10_000,
  });
  return pool;
}

export function createDb(pool: pg.Pool): Kysely<DB> {
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool }),
  });
}

export type DbClient = Kysely<DB> | Transaction<DB>;

export async function withRetryConnect<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries) throw err;
      attempt += 1;
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
}

export async function withTransaction<T>(
  db: Kysely<DB>,
  fn: (trx: Transaction<DB>) => Promise<T>,
): Promise<T> {
  return db.transaction().execute(fn);
}
