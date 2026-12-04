import { Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { ApiClientError } from "../../api/client.js";
import { WakingBanner } from "../../components/WakingBanner.js";
import { sanitizeNextPath } from "../../lib/urls.js";
import { useAuth } from "./AuthProvider.js";

export function LoginPage() {
  const { user, booting, isWaking, serverUnavailable, retryWake, login } = useAuth();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const nextPath = sanitizeNextPath(searchParams.get("next"));

  if (!booting && user) {
    return <Navigate to={nextPath} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Unable to sign in. Check your connection.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="jt-grid-bg relative min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[720px] -translate-x-1/2 -translate-y-1/3 rounded-full bg-[#B7F34A]/10 blur-[120px]"
      />
      <WakingBanner
        isWaking={isWaking}
        serverUnavailable={serverUnavailable}
        onRetry={retryWake}
      />

      <div className="relative z-10 flex flex-1 items-center justify-center p-4">
        <div className="w-full max-w-[400px] space-y-5">
          <div className="jt-panel rounded-2xl p-7 backdrop-blur-xl">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#C7F966] to-[#98DF26] text-[#09090B] shadow-[0_0_24px_-4px_rgba(183,243,74,0.7)]">
                <svg viewBox="0 0 20 20" fill="none" className="h-5 w-5" aria-hidden="true">
                  <path
                    d="M4 13.5L8.2 9.3L11 12.1L16 6.5"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M12.5 6.5H16V10"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <div>
                <h1 className="text-lg font-semibold tracking-[-0.02em]">JobTrail</h1>
                <p className="text-xs text-[#A1A1AA]">Personal application command center</p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-500/35 bg-red-950/35 px-3.5 py-2.5 text-xs text-red-200"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-[#D4D4D8]">
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="jt-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#52525B]"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-[#D4D4D8]"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="jt-input w-full rounded-xl px-3.5 py-2.5 pr-10 text-sm placeholder:text-[#52525B]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-2.5 rounded-md p-1 text-[#71717A] hover:text-[#FAFAFA]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || booting}
                className="jt-btn-primary mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{booting ? "Connecting…" : submitting ? "Signing in…" : "Sign in"}</span>
              </button>
            </form>
          </div>

          <div className="flex items-center justify-center gap-2 text-[11px] text-[#71717A]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#B7F34A]/80" />
            <span>Self-hosted · Argon2id + Rotating Session Cookies</span>
          </div>
        </div>
      </div>
    </div>
  );
}
