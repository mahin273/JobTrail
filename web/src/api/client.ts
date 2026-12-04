import type { AuthTokenResponse, ErrorResponse } from "@jobtrail/contracts";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;
  readonly requestId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>,
    requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.requestId = requestId;
  }
}

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let authFailureHandler: (() => void) | null = null;
let customTokenRefresher: (() => Promise<string | null>) | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function onAuthFailure(handler: () => void) {
  authFailureHandler = handler;
}

export function registerTokenRefresher(refresher: (() => Promise<string | null>) | null) {
  customTokenRefresher = refresher;
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

function resolveApiUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  if (typeof window !== "undefined" && window.location?.origin?.startsWith("http")) {
    return `${window.location.origin}${path}`;
  }
  return `http://localhost:5173${path}`;
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      if (customTokenRefresher) {
        const nextToken = await customTokenRefresher();
        setAccessToken(nextToken);
        return nextToken;
      }
      const res = await fetch(resolveApiUrl("/api/v1/auth/refresh"), {
        method: "POST",
        credentials: "include",
        headers: {
          "X-Requested-With": "jobtrail",
        },
      });
      if (!res.ok) {
        setAccessToken(null);
        return null;
      }
      const data = (await res.json()) as AuthTokenResponse;
      setAccessToken(data.access_token);
      return data.access_token;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const res = await fetch(resolveApiUrl("/api/v1/healthz"), { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit & { skipAuth?: boolean; retryGet?: boolean } = {},
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const isGet = method === "GET";
  const maxRetries = isGet && init.retryGet !== false ? 3 : 0;

  let attempt = 0;
  let retriedAuth = false;

  while (true) {
    const headers = new Headers(init.headers);
    if (!init.skipAuth && inMemoryAccessToken) {
      headers.set("Authorization", `Bearer ${inMemoryAccessToken}`);
    }
    if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    let res: Response;
    try {
      res = await fetch(resolveApiUrl(path), {
        ...init,
        method,
        headers,
        credentials: "include",
      });
    } catch (err) {
      if (attempt < maxRetries) {
        attempt += 1;
        await sleep(500 * attempt);
        continue;
      }
      throw new ApiClientError(
        503,
        "unavailable",
        err instanceof Error ? err.message : "Network error",
      );
    }

    if (res.status === 401 && !init.skipAuth && !retriedAuth) {
      retriedAuth = true;
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        continue;
      }
      authFailureHandler?.();
      throw new ApiClientError(401, "unauthorized", "Session expired.");
    }

    if (TRANSIENT_STATUSES.has(res.status) && attempt < maxRetries) {
      attempt += 1;
      await sleep(750 * attempt);
      continue;
    }

    if (!res.ok) {
      let parsed: ErrorResponse | null = null;
      try {
        parsed = (await res.json()) as ErrorResponse;
      } catch {
        // non-json error
      }
      throw new ApiClientError(
        res.status,
        parsed?.error?.code ?? "internal",
        parsed?.error?.message ?? `Request failed (${res.status})`,
        parsed?.error?.fields,
        parsed?.error?.request_id,
      );
    }

    if (res.status === 204) {
      return undefined as T;
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      return (await res.json()) as T;
    }
    return (await res.text()) as unknown as T;
  }
}
