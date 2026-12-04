# JobTrail

Personal job-application tracking platform built as a TypeScript monorepo (`contracts`, `backend`, `web`, `extension`) backed by PostgreSQL 17.

## Architecture

- **`contracts/` (`@jobtrail/contracts`)** — Shared Zod v4 schemas, OpenAPI DTOs, error codes, and inferred TypeScript types.
- **`backend/` (`@jobtrail/backend`)** — Modular monolith API (`Hono` + `@hono/zod-openapi` + `Kysely` + `pg` + `hash-wasm` argon2id + `jose` JWT + plain SQL migrations).
- **`web/` (`@jobtrail/web`)** — React 19 + TypeScript + Vite SPA/PWA with Tailwind CSS, TanStack Query, dnd-kit Kanban board, and Recharts analytics.
- **`extension/` (`@jobtrail/extension`)** — Manifest V3 browser extension for one-click job capture from job boards and company career pages (see [extension/README.md](./extension/README.md)).

## Local Quick Start (< 10 minutes)

Prerequisites: **Node.js 24+** and **Docker** (for PostgreSQL 17).

```bash
cp .env.example .env
# Populate JWT_SECRET and CRON_SECRET (>= 32 random chars) in .env

make install
make up
make migrate
make create-user EMAIL=you@example.com
make seed          # optional: seeds dev@jobtrail.local with sample applications
```

Start the API and web dev servers in two terminals:

```bash
make dev-api       # http://localhost:8080 (OpenAPI UI at /docs)
make dev-web       # http://localhost:5173
```

## Verification Commands

```bash
make lint          # ESLint across all workspaces
make typecheck     # TypeScript check across all workspaces
make test          # Vitest unit & Postgres integration tests
make check         # lint + typecheck + test
make openapi       # Regenerate backend/openapi.yaml
npm run build --workspaces --if-present
make e2e           # Playwright E2E suite (requires built backend + web)
```

## Production Deployment ($0/month stack)

- **Database**: Neon Postgres 17 (pooled `DATABASE_URL`, direct `MIGRATE_DATABASE_URL`).
- **Neon Auth (optional email-verified sign-up)**: Enable Neon Auth in the Neon Console (Sign-up with Email + Verify at Sign-up), then set `NEON_AUTH_BASE_URL` / `NEON_AUTH_JWKS_URL` on the API (and optionally `VITE_NEON_AUTH_URL` in web). Leave blank to keep single-user CLI login (`make create-user`).
- **Backend API**: Render Web Service using [`render.yaml`](./render.yaml) and [`backend/Dockerfile`](./backend/Dockerfile).
- **Web Frontend**: Vercel using [`web/vercel.json`](./web/vercel.json) (update `YOUR-API.onrender.com` rewrite destination).
- **Scheduled Cron & Encrypted Backups**: [`.github/workflows/cron.yml`](./.github/workflows/cron.yml) pings `POST /api/v1/internal/cron/tick` every 30 minutes; [`.github/workflows/backup.yml`](./.github/workflows/backup.yml) creates weekly `age`-encrypted `pg_dump` artifacts.
