import { jwtVerify, SignJWT } from "jose";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const ISSUER = "jobtrail";

export interface JwtClaims {
  sub: string;
}

export async function signAccessJwt(
  userId: string,
  env: Pick<Env, "JWT_SECRET">,
  clock: Clock,
): Promise<string> {
  const nowSec = Math.floor(clock.now().getTime() / 1000);
  const secret = new TextEncoder().encode(env.JWT_SECRET);
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + ACCESS_TOKEN_TTL_SECONDS)
    .sign(secret);
}

export type JwtVerifyResult =
  | { ok: true; userId: string }
  | { ok: false; expired: boolean };

export async function verifyAccessJwt(
  token: string,
  env: Pick<Env, "JWT_SECRET" | "JWT_SECRET_PREVIOUS">,
  clock: Clock,
): Promise<JwtVerifyResult> {
  const secrets = [env.JWT_SECRET];
  if (env.JWT_SECRET_PREVIOUS) {
    secrets.push(env.JWT_SECRET_PREVIOUS);
  }

  let wasExpired = false;
  for (const rawSecret of secrets) {
    try {
      const secret = new TextEncoder().encode(rawSecret);
      const { payload } = await jwtVerify(token, secret, {
        issuer: ISSUER,
        algorithms: ["HS256"],
        currentDate: clock.now(),
      });
      if (typeof payload.sub === "string" && payload.sub.length > 0) {
        return { ok: true, userId: payload.sub };
      }
    } catch (err) {
      if (err instanceof Error && err.name === "JWTExpired") {
        wasExpired = true;
      }
    }
  }

  return { ok: false, expired: wasExpired };
}
