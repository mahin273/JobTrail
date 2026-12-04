import { createAuthClient } from "@neondatabase/auth";
import { BetterAuthReactAdapter } from "@neondatabase/auth/react/adapters";

export type NeonAuthClient = ReturnType<typeof buildClient>;

const capturedJwts = new Map<string, string>();

function isJwtString(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("eyJ") && value.split(".").length === 3;
}

function isJwtFresh(token: string): boolean {
  try {
    const parts = token.split(".");
    const payload = JSON.parse(atob(parts[1] ?? "")) as { exp?: number };
    if (typeof payload.exp !== "number") return true;
    return payload.exp * 1000 > Date.now() + 10_000;
  } catch {
    return false;
  }
}

function buildClient(normalizedUrl: string) {
  return createAuthClient(normalizedUrl, {
    adapter: BetterAuthReactAdapter({
      fetchOptions: {
        onSuccess: (ctx) => {
          const jwt = ctx.response?.headers?.get("set-auth-jwt");
          if (isJwtString(jwt)) {
            capturedJwts.set(normalizedUrl, jwt);
          }
        },
      },
    }),
  });
}

const clients = new Map<string, NeonAuthClient>();

export function getEnvNeonAuthUrl(): string {
  const raw = import.meta.env.VITE_NEON_AUTH_URL as string | undefined;
  return raw ? raw.trim().replace(/\/+$/, "") : "";
}

export function getNeonAuthClient(url: string): NeonAuthClient {
  const normalized = url.trim().replace(/\/+$/, "");
  let client = clients.get(normalized);
  if (!client) {
    client = buildClient(normalized);
    clients.set(normalized, client);
  }
  return client;
}

export function clearCapturedNeonJwt(url: string) {
  capturedJwts.delete(url.trim().replace(/\/+$/, ""));
}

/**
 * Fetches an EdDSA JWT from Neon Auth, bypassing @neondatabase/auth's
 * beforeFetch `/token` cache interception (which otherwise returns `{ session, user }`
 * without a top-level `.token` field).
 */
export async function fetchNeonJwtToken(
  client: NeonAuthClient,
  url: string,
): Promise<string | null> {
  const normalized = url.trim().replace(/\/+$/, "");

  try {
    const tokenRes = await client.token({
      fetchOptions: { headers: { "X-Force-Fetch": "1" } },
    });
    const directToken = (tokenRes.data as { token?: unknown } | null)?.token;
    if (isJwtString(directToken)) {
      capturedJwts.set(normalized, directToken);
      return directToken;
    }
  } catch {
    // Fallback below
  }

  try {
    const sessionRes = await client.getSession({
      fetchOptions: { headers: { "X-Force-Fetch": "1" } },
    });
    const sessionToken = (sessionRes.data?.session as { token?: unknown } | undefined)?.token;
    if (isJwtString(sessionToken)) {
      capturedJwts.set(normalized, sessionToken);
      return sessionToken;
    }
  } catch {
    // Fallback below
  }

  const cached = capturedJwts.get(normalized);
  if (cached && isJwtFresh(cached)) {
    return cached;
  }

  return null;
}
