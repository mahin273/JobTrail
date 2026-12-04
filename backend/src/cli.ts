import { runMigrations } from "./db/migrate.js";

async function main() {
  const [, , command] = process.argv;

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
    default: {
      console.error(`Unknown or unimplemented CLI command: ${command ?? "(none)"}`);
      console.error("Available commands: migrate");
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
