import { z } from "zod";

const booleanFromEnv = z
  .enum(["true", "false", "1", "0"])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === "true" || v === "1"));

export const EnvSchema = z.object({
  APP_ENV: z.enum(["local", "test", "prod"]).default("local"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  PUBLIC_BASE_URL: z.string().url().default("http://localhost:5173"),
  API_ORIGIN: z.string().url().default("http://localhost:8080"),

  DATABASE_URL: z.string().min(1),
  MIGRATE_DATABASE_URL: z.string().min(1).optional(),
  AUTO_MIGRATE: booleanFromEnv.transform((v) => v ?? true),
  DB_MAX_CONNS: z.coerce.number().int().min(1).max(50).default(5),

  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_SECRET_PREVIOUS: z.string().optional().default(""),
  COOKIE_SECURE: booleanFromEnv,
  ALLOW_SIGNUP: booleanFromEnv.transform((v) => v ?? false),
  NEON_AUTH_BASE_URL: z.string().optional().default(""),
  NEON_AUTH_JWKS_URL: z.string().optional().default(""),

  S3_BUCKET: z.string().optional().default(""),
  AWS_ENDPOINT_URL_S3: z.string().optional().default(""),
  AWS_ACCESS_KEY_ID: z.string().optional().default(""),
  AWS_SECRET_ACCESS_KEY: z.string().optional().default(""),
  AWS_REGION: z.string().optional().default("us-east-2"),

  CRON_SECRET: z.string().min(32, "CRON_SECRET must be at least 32 characters"),

  TELEGRAM_BOT_TOKEN: z.string().optional().default(""),
  TELEGRAM_BOT_USERNAME: z.string().optional().default(""),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional().default(""),

  VAPID_PUBLIC_KEY: z.string().optional().default(""),
  VAPID_PRIVATE_KEY: z.string().optional().default(""),
  VAPID_SUBJECT: z.string().optional().default("mailto:admin@jobtrail.local"),

  ARGON2_MEMORY_KIB: z.coerce.number().int().min(4096).max(262144).default(65536),
  ARGON2_TIME: z.coerce.number().int().min(1).max(16).default(3),
  ARGON2_PARALLELISM: z.coerce.number().int().min(1).max(8).default(2),

  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  GIT_COMMIT: z.string().optional().default(""),
  RENDER_GIT_COMMIT: z.string().optional().default(""),
});

export type Env = z.infer<typeof EnvSchema> & {
  MIGRATE_DATABASE_URL: string;
  COOKIE_SECURE: boolean;
  COMMIT_SHA: string;
};

export function parseEnv(raw: Record<string, string | undefined> = process.env): Env {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const data = parsed.data;
  const baseNeonUrl = data.NEON_AUTH_BASE_URL.trim().replace(/\/+$/, "");
  const jwksUrl =
    data.NEON_AUTH_JWKS_URL.trim() ||
    (baseNeonUrl ? `${baseNeonUrl}/.well-known/jwks.json` : "");
  return {
    ...data,
    NEON_AUTH_BASE_URL: baseNeonUrl,
    NEON_AUTH_JWKS_URL: jwksUrl,
    MIGRATE_DATABASE_URL: data.MIGRATE_DATABASE_URL || data.DATABASE_URL,
    COOKIE_SECURE: data.COOKIE_SECURE ?? data.APP_ENV === "prod",
    COMMIT_SHA: data.GIT_COMMIT || data.RENDER_GIT_COMMIT || "dev",
  };
}
