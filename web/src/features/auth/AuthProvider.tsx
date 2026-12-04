import type { AuthConfigResponse, AuthTokenResponse, UserProfile } from "@jobtrail/contracts";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  apiFetch,
  checkBackendHealth,
  onAuthFailure,
  refreshAccessToken,
  registerTokenRefresher,
  setAccessToken,
} from "../../api/client.js";
import {
  clearCapturedNeonJwt,
  fetchNeonJwtToken,
  getEnvNeonAuthUrl,
  getNeonAuthClient,
  type NeonAuthClient,
} from "./neonAuthClient.js";

export class EmailVerificationRequiredError extends Error {
  readonly email: string;
  constructor(email: string, message = "Please verify your email before signing in.") {
    super(message);
    this.name = "EmailVerificationRequiredError";
    this.email = email;
  }
}

export interface SignUpResult {
  status: "signed_in" | "verify_email";
  email: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  booting: boolean;
  isWaking: boolean;
  serverUnavailable: boolean;
  authMode: "neon" | "local";
  allowSignup: boolean;
  login: (email: string, password: string) => Promise<void>;
  signUp: (input: { email: string; password: string; name?: string }) => Promise<SignUpResult>;
  verifyEmailOtp: (email: string, otp: string) => Promise<"signed_in" | "needs_signin">;
  resendVerificationOtp: (email: string) => Promise<void>;
  resendVerificationLink: (email: string) => Promise<void>;
  completeVerificationFromLink: () => Promise<boolean>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  setUser: (user: UserProfile | null) => void;
  retryWake: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(err: { message?: string; statusText?: string } | null | undefined, fallback: string): string {
  return err?.message || err?.statusText || fallback;
}

function isUnverifiedError(err: { code?: string; message?: string; status?: number } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "EMAIL_NOT_VERIFIED" || err.status === 403) return true;
  return Boolean(err.message && /email.*not.*verif|verify.*email/i.test(err.message));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [isWaking, setIsWaking] = useState(false);
  const [serverUnavailable, setServerUnavailable] = useState(false);
  const [wakeAttemptKey, setWakeAttemptKey] = useState(0);
  const [neonAuthUrl, setNeonAuthUrl] = useState<string>(() => getEnvNeonAuthUrl());
  const [allowSignup, setAllowSignup] = useState<boolean>(false);

  const navigate = useNavigate();
  const location = useLocation();

  const authMode: "neon" | "local" = neonAuthUrl ? "neon" : "local";

  const getActiveNeonClient = useCallback((): NeonAuthClient => {
    if (!neonAuthUrl) {
      throw new Error("Neon Auth URL is not configured.");
    }
    return getNeonAuthClient(neonAuthUrl);
  }, [neonAuthUrl]);

  const hydrateNeonUser = useCallback(
    async (client: NeonAuthClient, urlOverride?: string): Promise<boolean> => {
      const targetUrl = urlOverride || neonAuthUrl;
      const jwt = await fetchNeonJwtToken(client, targetUrl);
      if (!jwt) return false;
      setAccessToken(jwt);
      const me = await apiFetch<UserProfile>("/api/v1/me");
      setUser(me);
      return true;
    },
    [neonAuthUrl],
  );

  useEffect(() => {
    if (!neonAuthUrl) {
      registerTokenRefresher(null);
      return;
    }
    const client = getNeonAuthClient(neonAuthUrl);
    registerTokenRefresher(() => fetchNeonJwtToken(client, neonAuthUrl));
    return () => {
      registerTokenRefresher(null);
    };
  }, [neonAuthUrl]);

  useEffect(() => {
    onAuthFailure(() => {
      setUser(null);
      setAccessToken(null);
      const current = `${location.pathname}${location.search}`;
      if (!location.pathname.startsWith("/login") && !location.pathname.startsWith("/welcome")) {
        navigate(`/login?next=${encodeURIComponent(current)}`, { replace: true });
      }
    });
  }, [location.pathname, location.search, navigate]);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      setBooting(true);
      setServerUnavailable(false);

      // Cold-start health check loop (2s, 4s, 8s, 16s... up to ~90s total)
      let delayMs = 2000;
      let totalWaitMs = 0;
      let healthy = await checkBackendHealth();

      while (!healthy && !cancelled && totalWaitMs < 90_000) {
        setIsWaking(true);
        await new Promise((r) => setTimeout(r, delayMs));
        totalWaitMs += delayMs;
        delayMs = Math.min(delayMs * 2, 16_000);
        healthy = await checkBackendHealth();
      }

      if (cancelled) return;
      setIsWaking(false);

      if (!healthy) {
        setServerUnavailable(true);
        setBooting(false);
        return;
      }

      let resolvedNeonUrl = getEnvNeonAuthUrl();
      let resolvedAllowSignup = false;
      try {
        const cfg = await apiFetch<AuthConfigResponse>("/api/v1/auth/config", {
          skipAuth: true,
          retryGet: false,
        });
        resolvedAllowSignup = Boolean(cfg.allow_signup);
        if (!resolvedNeonUrl && cfg.neon_auth_url) {
          resolvedNeonUrl = cfg.neon_auth_url.trim().replace(/\/+$/, "");
        }
      } catch {
        // Fallback if /auth/config is unavailable (e.g. unit test mocks)
      }

      if (cancelled) return;
      setNeonAuthUrl(resolvedNeonUrl);
      setAllowSignup(resolvedAllowSignup);

      if (resolvedNeonUrl) {
        try {
          const client = getNeonAuthClient(resolvedNeonUrl);
          registerTokenRefresher(() => fetchNeonJwtToken(client, resolvedNeonUrl));
          const sessionRes = await client.getSession({
            fetchOptions: { headers: { "X-Force-Fetch": "1" } },
          });
          if (!cancelled && sessionRes.data?.session) {
            await hydrateNeonUser(client, resolvedNeonUrl);
          }
        } catch {
          if (!cancelled) {
            setAccessToken(null);
            setUser(null);
          }
        }
        if (!cancelled) setBooting(false);
        return;
      }

      const token = await refreshAccessToken();
      if (cancelled) return;
      if (token) {
        try {
          const me = await apiFetch<UserProfile>("/api/v1/me");
          if (!cancelled) setUser(me);
        } catch {
          if (!cancelled) {
            setAccessToken(null);
            setUser(null);
          }
        }
      }
      if (!cancelled) setBooting(false);
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, [wakeAttemptKey, hydrateNeonUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      if (neonAuthUrl) {
        const client = getActiveNeonClient();
        const res = await client.signIn.email({ email, password });
        if (res.error) {
          if (isUnverifiedError(res.error)) {
            throw new EmailVerificationRequiredError(
              email,
              formatAuthError(res.error, "Verify your email before signing in."),
            );
          }
          throw new Error(formatAuthError(res.error, "Invalid email or password."));
        }
        try {
          const hydrated = await hydrateNeonUser(client);
          if (!hydrated) {
            throw new Error("Could not obtain an access token after signing in.");
          }
        } catch (err) {
          if (err instanceof Error && /verify/i.test(err.message)) {
            throw new EmailVerificationRequiredError(email, err.message);
          }
          throw err;
        }
        return;
      }

      const res = await apiFetch<AuthTokenResponse>("/api/v1/auth/login", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({ email, password }),
      });
      setAccessToken(res.access_token);
      setUser(res.user);
    },
    [neonAuthUrl, getActiveNeonClient, hydrateNeonUser],
  );

  const signUp = useCallback(
    async (input: { email: string; password: string; name?: string }): Promise<SignUpResult> => {
      const normalizedEmail = input.email.trim().toLowerCase();
      if (neonAuthUrl) {
        const client = getActiveNeonClient();
        const displayName = input.name?.trim() || normalizedEmail.split("@")[0] || "User";
        const res = await client.signUp.email({
          email: normalizedEmail,
          password: input.password,
          name: displayName,
          callbackURL: `${window.location.origin}/login`,
        });
        if (res.error) {
          throw new Error(formatAuthError(res.error, "Could not create account."));
        }
        if (res.data?.user?.emailVerified && res.data?.token) {
          const hydrated = await hydrateNeonUser(client);
          if (hydrated) {
            return { status: "signed_in", email: normalizedEmail };
          }
        }
        return { status: "verify_email", email: normalizedEmail };
      }

      const res = await apiFetch<AuthTokenResponse>("/api/v1/auth/register", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({
          email: normalizedEmail,
          password: input.password,
          ...(input.name?.trim() ? { display_name: input.name.trim() } : {}),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        }),
      });
      setAccessToken(res.access_token);
      setUser(res.user);
      return { status: "signed_in", email: normalizedEmail };
    },
    [neonAuthUrl, getActiveNeonClient, hydrateNeonUser],
  );

  const verifyEmailOtp = useCallback(
    async (email: string, otp: string): Promise<"signed_in" | "needs_signin"> => {
      const client = getActiveNeonClient();
      const res = await client.emailOtp.verifyEmail({
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
      });
      if (res.error) {
        throw new Error(formatAuthError(res.error, "Invalid or expired verification code."));
      }
      const hydrated = await hydrateNeonUser(client);
      return hydrated ? "signed_in" : "needs_signin";
    },
    [getActiveNeonClient, hydrateNeonUser],
  );

  const resendVerificationOtp = useCallback(
    async (email: string) => {
      const client = getActiveNeonClient();
      const res = await client.emailOtp.sendVerificationOtp({
        email: email.trim().toLowerCase(),
        type: "email-verification",
      });
      if (res.error) {
        throw new Error(formatAuthError(res.error, "Failed to send verification code."));
      }
    },
    [getActiveNeonClient],
  );

  const resendVerificationLink = useCallback(
    async (email: string) => {
      const client = getActiveNeonClient();
      const res = await client.sendVerificationEmail({
        email: email.trim().toLowerCase(),
        callbackURL: `${window.location.origin}/login`,
      });
      if (res.error) {
        throw new Error(formatAuthError(res.error, "Failed to send verification link."));
      }
    },
    [getActiveNeonClient],
  );

  const completeVerificationFromLink = useCallback(async (): Promise<boolean> => {
    if (!neonAuthUrl) return false;
    const client = getActiveNeonClient();
    const sessionRes = await client.getSession();
    if (!sessionRes.data?.session) return false;
    return hydrateNeonUser(client);
  }, [neonAuthUrl, getActiveNeonClient, hydrateNeonUser]);

  const logout = useCallback(async () => {
    try {
      if (neonAuthUrl) {
        clearCapturedNeonJwt(neonAuthUrl);
        const client = getActiveNeonClient();
        await client.signOut();
      } else {
        await apiFetch("/api/v1/auth/logout", {
          method: "POST",
          skipAuth: true,
          headers: { "X-Requested-With": "jobtrail" },
        });
      }
    } finally {
      setAccessToken(null);
      setUser(null);
      navigate("/login", { replace: true });
    }
  }, [neonAuthUrl, getActiveNeonClient, navigate]);

  const logoutAll = useCallback(async () => {
    try {
      if (neonAuthUrl) {
        clearCapturedNeonJwt(neonAuthUrl);
        const client = getActiveNeonClient();
        await client.revokeSessions();
        await client.signOut();
      } else {
        await apiFetch("/api/v1/auth/logout-all", { method: "POST" });
      }
    } finally {
      setAccessToken(null);
      setUser(null);
      navigate("/login", { replace: true });
    }
  }, [neonAuthUrl, getActiveNeonClient, navigate]);

  const retryWake = useCallback(() => {
    setWakeAttemptKey((k) => k + 1);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        booting,
        isWaking,
        serverUnavailable,
        authMode,
        allowSignup,
        login,
        signUp,
        verifyEmailOtp,
        resendVerificationOtp,
        resendVerificationLink,
        completeVerificationFromLink,
        logout,
        logoutAll,
        setUser,
        retryWake,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
