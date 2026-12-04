# JobTrail

**Built for my own job search as a fresh graduate** — when applying across LinkedIn, referrals, and company career sites turned into a messy spreadsheet where follow-ups slipped through the cracks and I could never remember which resume version I sent where.

JobTrail is a fast, monochrome, keyboard-first personal career CRM that keeps every application, interview round, deadline, follow-up reminder, resume version, and contact in one self-hostable workspace.

**Live demo / web app:** [job-trail-mk.vercel.app](https://job-trail-mk.vercel.app)

---

## Screenshots

### Landing & Workspace Overview
![JobTrail Landing Page](./.github/screenshots/landing.png)

![JobTrail Home Dashboard](./.github/screenshots/home.png)

### Kanban Pipeline Board
![JobTrail Pipeline Board](./.github/screenshots/board.png)

### Calendar & Interview Schedule
![JobTrail Calendar](./.github/screenshots/calendar.png)

### Funnel & Source Analytics
![JobTrail Analytics](./.github/screenshots/analytics.png)

---

## Why I Built It (and What It Does)

- **Pipeline Board & URL-Synced Table** — Track active roles across 6 stages (`Wishlist`, `Applied`, `Screening`, `Assessment`, `Interviewing`, `Offer`) and 3 closed outcomes (`Rejected`, `Withdrawn`, `Ghosted`). Filter by keyword, status, priority, source, or tags with shareable URLs and bulk updates.
- **Zero Missed Follow-Ups & Interviews** — Moving a role to `Applied` automatically schedules a follow-up reminder; scheduling an interview creates `-24h` and `-2h` prep reminders automatically. Snooze, complete, or dismiss from **Next actions**, in-app notifications, or **Telegram** (`/today` + daily digest).
- **Month, Week & Agenda Calendar + ICS Sync** — View interviews (with IANA timezone support), deadlines, and open reminders in one calendar, or subscribe from Google / Apple Calendar using a rotatable private `.ics` feed URL.
- **Duplicate Checks & One-Click Browser Capture** — Type `n` anywhere to capture a role with live duplicate warnings (by normalized job URL or company + role), or clip postings directly from LinkedIn, Greenhouse, Lever, Ashby, Workday, and JSON-LD job sites using the included Chrome/Edge [browser extension](./extension/README.md).
- **Resume & Source Analytics** — Link resume and cover-letter versions to each application to see which resume version, job board, or referral channel earns replies and interviews.
- **Data Ownership & Portability** — Import old spreadsheets via the column-mapped CSV wizard (with one-click batch undo) and export your full dataset anytime in JSON or CSV.

### Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `n` | Quick add application |
| `/` | Focus global search |
| `g` then `h` | Home dashboard |
| `g` then `b` | Kanban board |
| `g` then `t` | Table view |
| `g` then `c` | Calendar |
| `g` then `a` | Analytics |
| `?` | Shortcuts reference |

---

## Tech Stack

- **Monorepo (`npm` workspaces):** `contracts`, `backend`, `web`, `extension`
- **Contracts (`@jobtrail/contracts`):** Shared Zod v4 schemas and inferred TypeScript types across API, web, and extension
- **Backend (`@jobtrail/backend`):** Hono + `@hono/zod-openapi`, Kysely + `pg`, PostgreSQL 17, Argon2id (`hash-wasm`), `jose` (HS256 + EdDSA JWKS), plain SQL migrations
- **Frontend (`@jobtrail/web`):** React 19, Vite, TypeScript, Tailwind CSS, `shadcn/ui` (Radix primitives), Framer Motion, TanStack Query, `@dnd-kit`, Recharts, `vite-plugin-pwa`, `@neondatabase/auth` (optional)
- **Browser Extension (`@jobtrail/extension`):** Manifest V3 quick-capture extension (`tsup` bundle)

---

## Local Quick Start

Prerequisites: **Node.js 24+** and **Docker** (PostgreSQL 17).

```bash
cp .env.example .env
# Set JWT_SECRET and CRON_SECRET (>= 32 random chars, e.g. `openssl rand -hex 32`)

make install
make up
make migrate
make create-user EMAIL=you@example.com
make seed          # optional: seeds dev@jobtrail.local with sample applications
```

Start the API and web dev servers in two terminals:

```bash
make dev-api       # http://localhost:8080 (OpenAPI docs at /docs)
make dev-web       # http://localhost:5173 (proxies /api -> :8080)
```

---

## Verification Commands

```bash
make lint          # ESLint across all workspaces
make typecheck     # TypeScript check across all workspaces
make test          # Vitest unit & PostgreSQL integration tests
make check         # lint + typecheck + test
make openapi       # Regenerate backend/openapi.yaml
npm run build --workspaces --if-present
make e2e           # Playwright E2E suite (requires built backend + web)
```

---

## Free-Tier Cloud Deployment ($0/month stack)

- **Database:** Neon PostgreSQL 17 (pooled `DATABASE_URL`, direct `MIGRATE_DATABASE_URL`).
- **Authentication:** Use built-in self-hosted Argon2id + CLI bootstrap (`make create-user`), **or** enable **Neon Auth** in the Neon Console (Sign-up with Email + Verify at Sign-up) and set `NEON_AUTH_BASE_URL` / `NEON_AUTH_JWKS_URL` on the API (plus optional `VITE_NEON_AUTH_URL` on the web app).
- **Backend API:** Render Web Service via [`render.yaml`](./render.yaml) and [`backend/Dockerfile`](./backend/Dockerfile) (`AUTO_MIGRATE=true` runs SQL migrations on startup).
- **Web Frontend:** Vercel (`Root Directory: web`, rewrite & CSP headers in [`web/vercel.json`](./web/vercel.json)).
- **Cron & Encrypted Backups:** [`.github/workflows/cron.yml`](./.github/workflows/cron.yml) pings `POST /api/v1/internal/cron/tick` every 30 minutes for reminders; [`.github/workflows/backup.yml`](./.github/workflows/backup.yml) saves weekly `age`-encrypted `pg_dump` artifacts.

---

## License

Personal project — use, adapt, and self-host freely for your own job search.
