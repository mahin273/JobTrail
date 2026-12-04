import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";
import { createDb, createPool } from "./db/pool.js";

let cachedFetch: ReturnType<typeof createApp>["fetch"] | null = null;

function getHandler() {
  if (!cachedFetch) {
    const env = parseEnv();
    const pool = createPool(env.DATABASE_URL, env.DB_MAX_CONNS);
    const db = createDb(pool);
    const app = createApp({ db, env });
    cachedFetch = app.fetch;
  }
  return cachedFetch;
}

export default {
  fetch(request: Request, ...args: unknown[]) {
    return getHandler()(request, ...(args as [unknown]));
  },
};
