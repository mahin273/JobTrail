import type { AuthTokenResponse, UserProfile } from "@jobtrail/contracts";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  apiFetch,
  checkBackendHealth,
  onAuthFailure,
  refreshAccessToken,
  setAccessToken,
} from "../../api/client.js";

interface AuthContextValue {
  user: UserProfile | null;
  booting: boolean;
  isWaking: boolean;
  serverUnavailable: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  setUser: (user: UserProfile | null) => void;
  retryWake: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [isWaking, setIsWaking] = useState(false);
  const [serverUnavailable, setServerUnavailable] = useState(false);
  const [wakeAttemptKey, setWakeAttemptKey] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();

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
  }, [wakeAttemptKey]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<AuthTokenResponse>("/api/v1/auth/login", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, password }),
    });
    setAccessToken(res.access_token);
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/v1/auth/logout", {
        method: "POST",
        skipAuth: true,
        headers: { "X-Requested-With": "jobtrail" },
      });
    } finally {
      setAccessToken(null);
      setUser(null);
      navigate("/login", { replace: true });
    }
  }, [navigate]);

  const logoutAll = useCallback(async () => {
    try {
      await apiFetch("/api/v1/auth/logout-all", { method: "POST" });
    } finally {
      setAccessToken(null);
      setUser(null);
      navigate("/login", { replace: true });
    }
  }, [navigate]);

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
        login,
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
