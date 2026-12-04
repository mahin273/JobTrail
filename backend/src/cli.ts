import readline from "node:readline/promises";
import { systemClock } from "./clock/clock.js";
import { runMigrations } from "./db/migrate.js";
import { createDb, createPool } from "./db/pool.js";
import { isBreachedPassword } from "./modules/auth/breached-passwords.js";
import { hashPassword } from "./modules/auth/password.js";
import * as applicationsService from "./modules/applications/service.js";
import * as authRepo from "./modules/auth/repo.js";
import * as usersRepo from "./modules/users/repo.js";

function getCliDbUrl(): string {
  const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL (or MIGRATE_DATABASE_URL) is required");
  }
  return url;
}

function getCliArgon2Params() {
  return {
    memorySize: Number(process.env.ARGON2_MEMORY_KIB || 65536),
    iterations: Number(process.env.ARGON2_TIME || 3),
    parallelism: Number(process.env.ARGON2_PARALLELISM || 2),
  };
}

function getArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const eq = args.find((a) => a.startsWith(`${flag}=`));
  if (eq) return eq.slice(flag.length + 1);
  return undefined;
}

async function promptPassword(label: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const pw = await rl.question(label);
    return pw;
  } finally {
    rl.close();
  }
}

async function main() {
  const [, , command, ...args] = process.argv;

  switch (command) {
    case "migrate": {
      const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
      if (!url) {
        throw new Error("MIGRATE_DATABASE_URL or DATABASE_URL is required");
      }
      const { applied } = await runMigrations(url);
      console.log(
        applied.length > 0
          ? `Applied migrations: ${applied.join(", ")}`
          : "No pending migrations.",
      );
      break;
    }

    case "create-user": {
      const dbUrl = getCliDbUrl();
      const email = getArg(args, "--email")?.trim().toLowerCase();
      if (!email) throw new Error("--email is required");
      const displayName = getArg(args, "--name") ?? "";
      const password =
        getArg(args, "--password") ?? (await promptPassword(`Password for ${email}: `));
      if (password.length < 10) {
        throw new Error("Password must be at least 10 characters");
      }
      if (isBreachedPassword(password)) {
        throw new Error("Password is on the breached-password list");
      }

      const pool = createPool(dbUrl, 2);
      const db = createDb(pool);
      try {
        const existing = await authRepo.findUserByEmailForAuth(db, email);
        if (existing) {
          throw new Error(`User ${email} already exists`);
        }
        const passwordHash = await hashPassword(password, getCliArgon2Params());
        const created = await authRepo.createUserRow(db, {
          email,
          passwordHash,
          displayName,
          timezone: "Asia/Dhaka",
        });
        console.log(`Created user ${created.email} (id=${created.id})`);
      } finally {
        await db.destroy();
      }
      break;
    }

    case "reset-password": {
      const dbUrl = getCliDbUrl();
      const email = getArg(args, "--email")?.trim().toLowerCase();
      if (!email) throw new Error("--email is required");
      const password =
        getArg(args, "--password") ?? (await promptPassword(`New password for ${email}: `));
      if (password.length < 10) {
        throw new Error("Password must be at least 10 characters");
      }
      if (isBreachedPassword(password)) {
        throw new Error("Password is on the breached-password list");
      }

      const pool = createPool(dbUrl, 2);
      const db = createDb(pool);
      try {
        const user = await authRepo.findUserByEmailForAuth(db, email);
        if (!user) {
          throw new Error(`User ${email} not found`);
        }
        const passwordHash = await hashPassword(password, getCliArgon2Params());
        await usersRepo.updatePasswordHash(db, user.id, passwordHash);
        await authRepo.revokeAllUserRefreshTokens(db, user.id, systemClock.now());
        console.log(`Password updated and all sessions revoked for ${email}`);
      } finally {
        await db.destroy();
      }
      break;
    }

    case "seed-dev": {
      if (process.env.APP_ENV === "prod") {
        throw new Error("Refusing to run seed-dev in prod environment");
      }
      const dbUrl = getCliDbUrl();
      const email = (getArg(args, "--email") ?? "dev@jobtrail.local").trim().toLowerCase();
      const password = getArg(args, "--password") ?? "DevOnlyPass!2026";
      const pool = createPool(dbUrl, 2);
      const db = createDb(pool);
      try {
        let user = await authRepo.findUserByEmailForAuth(db, email);
        if (!user) {
          const passwordHash = await hashPassword(password, getCliArgon2Params());
          const created = await authRepo.createUserRow(db, {
            email,
            passwordHash,
            displayName: "Dev User",
            timezone: "Asia/Dhaka",
          });
          user = await authRepo.findUserByIdForAuth(db, created.id);
        }
        if (!user) throw new Error("Failed to load seeded dev user");

        const existing = await db
          .selectFrom("applications")
          .select("id")
          .where("user_id", "=", user.id)
          .limit(1)
          .executeTakeFirst();
        if (existing) {
          console.log(`Dev user ${email} already has applications; skipping sample seed.`);
          break;
        }

        const today = new Date().toISOString().slice(0, 10);
        const samples = [
          {
            company: "Northstar Cloud",
            title: "Senior Backend Engineer",
            status: "interviewing" as const,
            source: "linkedin",
            priority: 1,
            applied_on: today,
            location: "Remote",
            work_mode: "remote" as const,
            tags: ["typescript", "postgres"],
          },
          {
            company: "Veloce Systems",
            title: "Platform Engineer",
            status: "applied" as const,
            source: "company_site",
            priority: 2,
            applied_on: today,
            location: "Dhaka",
            work_mode: "hybrid" as const,
            tags: ["docker", "node"],
          },
          {
            company: "Meridian Data",
            title: "Staff API Engineer",
            status: "wishlist" as const,
            source: "referral",
            priority: 1,
            applied_on: null,
            location: "Singapore",
            work_mode: "remote" as const,
            tags: ["architecture"],
          },
        ];

        const ctx = { db, clock: systemClock };
        for (const s of samples) {
          await applicationsService.createApplication(ctx, user.id, {
            company: s.company,
            title: s.title,
            status: s.status,
            source: s.source,
            job_url: "",
            location: s.location,
            work_mode: s.work_mode,
            priority: s.priority,
            applied_on: s.applied_on,
            job_description: "",
            tags: s.tags,
          });
        }
        console.log(`Seeded ${samples.length} dev applications for ${email}.`);
      } finally {
        await db.destroy();
      }
      break;
    }

    default: {
      console.error(`Unknown CLI command: ${command ?? "(none)"}`);
      console.error("Available commands: migrate, create-user, reset-password, seed-dev");
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
