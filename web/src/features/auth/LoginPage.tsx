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
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col">
      <WakingBanner
        isWaking={isWaking}
        serverUnavailable={serverUnavailable}
        onRetry={retryWake}
      />
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-xl border border-[#27272A] bg-[#111114] p-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-[#B7F34A]" />
            <h1 className="text-lg font-semibold tracking-tight">JobTrail</h1>
          </div>
          <p className="mt-1 text-sm text-[#A1A1AA]">Sign in to your tracker</p>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-[#A1A1AA]">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm text-[#FAFAFA] focus:border-[#B7F34A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-[#A1A1AA]">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm text-[#FAFAFA] focus:border-[#B7F34A] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || booting}
              className="w-full rounded-lg bg-[#B7F34A] px-4 py-2 text-sm font-semibold text-[#09090B] hover:brightness-95 disabled:opacity-50"
            >
              {booting ? "Connecting…" : submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
