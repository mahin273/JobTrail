import { motion } from "framer-motion";
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ApiClientError } from "../../api/client.js";
import { WakingBanner } from "../../components/WakingBanner.js";
import { Alert } from "../../components/ui/alert.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card.js";
import { Input } from "../../components/ui/input.js";
import { Label } from "../../components/ui/label.js";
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
    <div className="jt-grid-bg relative min-h-screen bg-black text-zinc-100 flex flex-col overflow-hidden">
      <WakingBanner
        isWaking={isWaking}
        serverUnavailable={serverUnavailable}
        onRetry={retryWake}
      />

      <div className="relative z-10 flex flex-1 items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[400px] space-y-5"
        >
          <Card className="shadow-2xl">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-800 bg-black text-zinc-100">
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
                  <CardTitle className="text-lg tracking-[-0.02em]">JobTrail</CardTitle>
                  <CardDescription>Personal application workspace</CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {errorMsg && (
                <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>
                  <Alert variant="destructive">{errorMsg}</Alert>
                </motion.div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="login-email">Email</Label>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="login-password">Password</Label>
                  <div className="relative">
                    <Input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      placeholder="••••••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-10"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-0.5 top-0.5 h-8 w-8"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  disabled={submitting || booting}
                  className="w-full"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{booting ? "Connecting…" : submitting ? "Signing in…" : "Sign in"}</span>
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="flex flex-col items-center gap-2 text-[11px] text-zinc-500">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-zinc-400" />
              <span>Self-hosted · Argon2id + Rotating Session Cookies</span>
            </div>
            <Link
              to="/welcome"
              className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-100 hover:underline"
            >
              <ArrowLeft className="h-3 w-3" />
              Back to landing page
            </Link>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
