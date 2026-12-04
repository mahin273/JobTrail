import { motion } from "framer-motion";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ApiClientError } from "../../api/client.js";
import { WakingBanner } from "../../components/WakingBanner.js";
import { Alert } from "../../components/ui/alert.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card.js";
import { Input } from "../../components/ui/input.js";
import { Label } from "../../components/ui/label.js";
import { Tabs, TabsList, TabsTrigger } from "../../components/ui/tabs.js";
import { sanitizeNextPath } from "../../lib/urls.js";
import { EmailVerificationRequiredError, useAuth } from "./AuthProvider.js";

export function LoginPage() {
  const {
    user,
    booting,
    isWaking,
    serverUnavailable,
    authMode,
    allowSignup,
    retryWake,
    login,
    signUp,
    verifyEmailOtp,
    resendVerificationOtp,
    resendVerificationLink,
    completeVerificationFromLink,
  } = useAuth();
  const [searchParams] = useSearchParams();

  const initialTab = searchParams.get("mode") === "signup" ? "signup" : "signin";
  const canSignUp = authMode === "neon" || allowSignup;

  const [tab, setTab] = useState<"signin" | "signup">(canSignUp ? initialTab : "signin");
  const [verifyEmailAddr, setVerifyEmailAddr] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const nextPath = sanitizeNextPath(searchParams.get("next"));

  if (!booting && user) {
    return <Navigate to={nextPath} replace />;
  }

  const activeTab = canSignUp ? tab : "signin";

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      if (err instanceof EmailVerificationRequiredError) {
        setVerifyEmailAddr(err.email);
        setInfoMsg("Your email is not verified yet. Enter your verification code or check your inbox.");
      } else if (err instanceof ApiClientError || err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Unable to sign in. Check your connection.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await signUp({ email: email.trim(), password, name: name.trim() });
      if (res.status === "verify_email") {
        setVerifyEmailAddr(res.email);
        setOtp("");
        setInfoMsg(`Verification details sent to ${res.email}.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to create account.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!verifyEmailAddr) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const outcome = await verifyEmailOtp(verifyEmailAddr, otp);
      if (outcome === "needs_signin") {
        setEmail(verifyEmailAddr);
        setVerifyEmailAddr(null);
        setTab("signin");
        setInfoMsg("Email verified! Please sign in with your password.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Invalid or expired verification code.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (!verifyEmailAddr) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await resendVerificationOtp(verifyEmailAddr);
      setInfoMsg(`Sent a new verification code to ${verifyEmailAddr}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to resend verification code.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendLink = async () => {
    if (!verifyEmailAddr) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await resendVerificationLink(verifyEmailAddr);
      setInfoMsg(`Sent a verification link to ${verifyEmailAddr}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to resend verification link.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckLinkSession = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const ok = await completeVerificationFromLink();
      if (!ok) {
        setErrorMsg("Verification is not active yet. Click the link in your email or enter your code.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to confirm verification status.");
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
          className="w-full max-w-[420px] space-y-5"
        >
          <Card className="shadow-2xl">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between gap-3">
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
                    <CardDescription>
                      {verifyEmailAddr
                        ? "Confirm your email address"
                        : authMode === "neon"
                          ? "Protected by Neon Auth verification"
                          : "Personal application workspace"}
                    </CardDescription>
                  </div>
                </div>
              </div>

              {canSignUp && !verifyEmailAddr && (
                <Tabs
                  value={activeTab}
                  onValueChange={(v) => {
                    setTab(v as "signin" | "signup");
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="mt-4"
                >
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="signin">Sign in</TabsTrigger>
                    <TabsTrigger value="signup">Sign up</TabsTrigger>
                  </TabsList>
                </Tabs>
              )}
            </CardHeader>

            <CardContent className="space-y-4">
              {errorMsg && (
                <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>
                  <Alert variant="destructive">{errorMsg}</Alert>
                </motion.div>
              )}

              {infoMsg && (
                <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>
                  <Alert>{infoMsg}</Alert>
                </motion.div>
              )}

              {verifyEmailAddr ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 rounded-md border border-zinc-800 bg-black p-3 text-xs text-zinc-300">
                    <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <div>
                      Enter the 6-digit verification code sent to{" "}
                      <span className="font-mono text-zinc-100">{verifyEmailAddr}</span>, or open the
                      verification link in your email.
                    </div>
                  </div>

                  <form onSubmit={handleVerifyOtp} className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="verify-otp">Verification code</Label>
                      <Input
                        id="verify-otp"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        required
                        minLength={4}
                        maxLength={12}
                        placeholder="123456"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value)}
                        className="font-mono tracking-widest"
                      />
                    </div>
                    <Button type="submit" size="lg" disabled={submitting} className="w-full">
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>{submitting ? "Verifying…" : "Verify & continue"}</span>
                    </Button>
                  </form>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={submitting}
                      onClick={() => void handleResendOtp()}
                    >
                      <RefreshCw className="h-3 w-3" />
                      Resend code
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={submitting}
                      onClick={() => void handleResendLink()}
                    >
                      Send link
                    </Button>
                  </div>

                  <div className="flex flex-col gap-2 pt-1">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={submitting}
                      onClick={() => void handleCheckLinkSession()}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      I clicked the verification link
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setVerifyEmailAddr(null);
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setTab("signin");
                      }}
                    >
                      Back to sign in
                    </Button>
                  </div>
                </div>
              ) : activeTab === "signup" ? (
                <form onSubmit={handleSignUp} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-name">Display name</Label>
                    <Input
                      id="signup-name"
                      type="text"
                      autoComplete="name"
                      maxLength={120}
                      placeholder="Mahin Khan"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="signup-email">Email</Label>
                    <Input
                      id="signup-email"
                      type="email"
                      autoComplete="email"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="signup-password">Password (min 10 chars)</Label>
                    <div className="relative">
                      <Input
                        id="signup-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={10}
                        placeholder="••••••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pr-10"
                      />
                      <Button
                        type="button"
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
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>{booting ? "Connecting…" : submitting ? "Creating account…" : "Create account"}</span>
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleSignIn} className="space-y-4">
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
                        type="button"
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
              )}
            </CardContent>
          </Card>

          <div className="flex flex-col items-center gap-2 text-[11px] text-zinc-500">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-zinc-400" />
              <span>
                {authMode === "neon"
                  ? "Neon Auth (EdDSA JWKS) · Email Verification Enabled"
                  : "Self-hosted · Argon2id + Rotating Session Cookies"}
              </span>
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
