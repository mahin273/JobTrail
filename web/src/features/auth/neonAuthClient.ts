import { createAuthClient } from "@neondatabase/auth";
import { BetterAuthReactAdapter } from "@neondatabase/auth/react/adapters";

export type NeonAuthClient = ReturnType<typeof buildClient>;

function buildClient(url: string) {
  return createAuthClient(url, {
    adapter: BetterAuthReactAdapter(),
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
