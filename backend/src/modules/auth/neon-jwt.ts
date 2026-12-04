import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";

const ASYMMETRIC_ALGS = ["EdDSA", "ES256", "RS256"] as const;
const jwksCache = new Map<string, JWTVerifyGetKey>();

function getRemoteJwks(jwksUrl: string): JWTVerifyGetKey {
  let cached = jwksCache.get(jwksUrl);
  if (!cached) {
    cached = createRemoteJWKSet(new URL(jwksUrl));
    jwksCache.set(jwksUrl, cached);
  }
  return cached;
}

export type NeonJwtVerifyResult =
  | {
      ok: true;
      externalAuthId: string;
      email: string;
      displayName: string;
    }
  | {
      ok: false;
      expired: boolean;
      unverified: boolean;
    };

export function tryDecodeJwtAlg(token: string): string | null {
  try {
    const header = decodeProtectedHeader(token);
    return typeof header.alg === "string" ? header.alg : null;
  } catch {
    return null;
  }
}

export async function verifyNeonAccessJwt(
  token: string,
  env: Pick<Env, "NEON_AUTH_JWKS_URL" | "NEON_AUTH_BASE_URL">,
  clock: Clock,
  keyResolver?: JWTVerifyGetKey,
): Promise<NeonJwtVerifyResult> {
  if (!env.NEON_AUTH_JWKS_URL && !keyResolver) {
    return { ok: false, expired: false, unverified: false };
  }

  const alg = tryDecodeJwtAlg(token);
  if (!alg || !ASYMMETRIC_ALGS.includes(alg as (typeof ASYMMETRIC_ALGS)[number])) {
    return { ok: false, expired: false, unverified: false };
  }

  try {
    const resolver = keyResolver ?? getRemoteJwks(env.NEON_AUTH_JWKS_URL);
    const { payload } = await jwtVerify(token, resolver, {
      algorithms: [...ASYMMETRIC_ALGS],
      currentDate: clock.now(),
    });

    if (env.NEON_AUTH_BASE_URL && typeof payload.iss === "string") {
      try {
        const expectedOrigin = new URL(env.NEON_AUTH_BASE_URL).origin;
        const tokenOrigin = new URL(payload.iss).origin;
        if (tokenOrigin !== expectedOrigin) {
          return { ok: false, expired: false, unverified: false };
        }
      } catch {
        return { ok: false, expired: false, unverified: false };
      }
    }

    const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!sub || !email) {
      return { ok: false, expired: false, unverified: false };
    }

    const emailVerified = payload.emailVerified === true || payload.email_verified === true;
    if (!emailVerified) {
      return { ok: false, expired: false, unverified: true };
    }

    const displayName = typeof payload.name === "string" ? payload.name.trim() : "";
    return {
      ok: true,
      externalAuthId: sub,
      email,
      displayName,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "JWTExpired") {
      return { ok: false, expired: true, unverified: false };
    }
    return { ok: false, expired: false, unverified: false };
  }
}
