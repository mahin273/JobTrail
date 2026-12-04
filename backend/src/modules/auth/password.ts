import crypto from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";
import type { Env } from "../../config/env.js";

export interface Argon2Params {
  memorySize: number;
  iterations: number;
  parallelism: number;
}

export function argon2ParamsFromEnv(env: Pick<Env, "ARGON2_MEMORY_KIB" | "ARGON2_TIME" | "ARGON2_PARALLELISM">): Argon2Params {
  return {
    memorySize: env.ARGON2_MEMORY_KIB,
    iterations: env.ARGON2_TIME,
    parallelism: env.ARGON2_PARALLELISM,
  };
}

export async function hashPassword(password: string, params: Argon2Params): Promise<string> {
  const salt = crypto.randomBytes(16);
  return argon2id({
    password,
    salt,
    parallelism: params.parallelism,
    iterations: params.iterations,
    memorySize: params.memorySize,
    hashLength: 32,
    outputType: "encoded",
  });
}

export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  if (!encodedHash.startsWith("$argon2id$")) return false;
  try {
    return await argon2Verify({ password, hash: encodedHash });
  } catch {
    return false;
  }
}

export function sha256Buffer(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function generateOpaqueToken(prefix = ""): string {
  return `${prefix}${crypto.randomBytes(32).toString("base64url")}`;
}

export function constantTimeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
