import type { PushConfigResponse } from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "../../api/client.js";
import { useApiTokens, useUpdateMe, useUsage } from "../../api/hooks.js";
import { useToast } from "../../components/Toast.js";
import { Alert } from "../../components/ui/alert.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card.js";
import { Input } from "../../components/ui/input.js";
import { Label } from "../../components/ui/label.js";
import { Separator } from "../../components/ui/separator.js";
import { Switch } from "../../components/ui/switch.js";
import { useAuth } from "../../features/auth/AuthProvider.js";
import { formatShortDate } from "../../lib/dates.js";
import {
  getActivePushSubscription,
  isWebPushSupported,
  serializePushSubscription,
  subscribeToBrowserPush,
} from "../../lib/push.js";

export function SettingsPage() {
  const { user, setUser, logoutAll } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const updateMe = useUpdateMe();
  const usageQuery = useUsage();
  const tokensQuery = useApiTokens();

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [timezone, setTimezone] = useState(user?.timezone ?? "Asia/Dhaka");
  const [followupDays, setFollowupDays] = useState(user?.followup_after_days ?? 7);
  const [staleDays, setStaleDays] = useState(user?.stale_after_days ?? 21);
  const [digestHour, setDigestHour] = useState(user?.digest_hour ?? 8);
  const [digestEnabled, setDigestEnabled] = useState(user?.digest_enabled ?? true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [tokenName, setTokenName] = useState("");
  const [createdTokenSecret, setCreatedTokenSecret] = useState<string | null>(null);

  const [calendarUrl, setCalendarUrl] = useState<string | null>(null);
  const [telegramCode, setTelegramCode] = useState<{
    code: string;
    bot_username: string;
    expires_at: string;
  } | null>(null);

  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState("");
  const [browserPushActive, setBrowserPushActive] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const pushConfigQuery = useQuery({
    queryKey: ["push-config"],
    queryFn: () => apiFetch<PushConfigResponse>("/api/v1/push/config"),
  });

  useEffect(() => {
    void getActivePushSubscription()
      .then((sub) => setBrowserPushActive(Boolean(sub)))
      .catch(() => setBrowserPushActive(false));
  }, []);

  useEffect(() => {
    if (user) {
      setDisplayName(user.display_name);
      setTimezone(user.timezone);
      setFollowupDays(user.followup_after_days);
      setStaleDays(user.stale_after_days);
      setDigestHour(user.digest_hour);
      setDigestEnabled(user.digest_enabled);
    }
  }, [user]);

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const updated = await updateMe.mutateAsync({
        display_name: displayName,
        timezone,
        followup_after_days: Number(followupDays),
        stale_after_days: Number(staleDays),
        digest_hour: Number(digestHour),
        digest_enabled: digestEnabled,
      });
      setUser(updated);
      pushToast({ variant: "success", message: "Settings saved" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to save settings",
      });
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/me/password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword("");
      setNewPassword("");
      pushToast({ variant: "success", message: "Password updated; other sessions signed out" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to change password",
      });
    }
  };

  const handleCreateToken = async (e: FormEvent) => {
    e.preventDefault();
    if (!tokenName.trim()) return;
    try {
      const created = await apiFetch<{ token: string }>("/api/v1/tokens", {
        method: "POST",
        body: JSON.stringify({ name: tokenName.trim(), scopes: ["capture"] }),
      });
      setCreatedTokenSecret(created.token);
      setTokenName("");
      void qc.invalidateQueries({ queryKey: ["api-tokens"] });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to create token",
      });
    }
  };

  const handleRevokeToken = async (id: string) => {
    await apiFetch(`/api/v1/tokens/${id}`, { method: "DELETE" });
    void qc.invalidateQueries({ queryKey: ["api-tokens"] });
    pushToast({ variant: "success", message: "Token revoked" });
  };

  const handleRotateCalendar = async () => {
    const res = await apiFetch<{ calendar_url: string }>("/api/v1/me/calendar-token/rotate", {
      method: "POST",
    });
    setCalendarUrl(res.calendar_url);
    pushToast({ variant: "success", message: "Calendar ICS URL rotated" });
  };

  const handleGenerateTelegramCode = async () => {
    const res = await apiFetch<{ code: string; bot_username: string; expires_at: string }>(
      "/api/v1/integrations/telegram/link-code",
      { method: "POST" },
    );
    setTelegramCode(res);
  };

  const handleUnlinkTelegram = async () => {
    await apiFetch("/api/v1/integrations/telegram", { method: "DELETE" });
    if (user) setUser({ ...user, telegram_linked: false });
    setTelegramCode(null);
    pushToast({ variant: "success", message: "Telegram unlinked" });
  };

  const handleEnablePush = async () => {
    const publicKey = pushConfigQuery.data?.public_key;
    if (!publicKey) return;
    setPushBusy(true);
    try {
      const sub = await subscribeToBrowserPush(publicKey);
      const serialized = serializePushSubscription(sub);
      await apiFetch("/api/v1/push/subscribe", {
        method: "POST",
        body: JSON.stringify(serialized),
      });
      setBrowserPushActive(true);
      void qc.invalidateQueries({ queryKey: ["push-config"] });
      pushToast({ variant: "success", message: "Browser push notifications enabled" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Could not enable push notifications",
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    try {
      const sub = await getActivePushSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await apiFetch("/api/v1/push/subscribe", {
          method: "DELETE",
          body: JSON.stringify({ endpoint }),
        });
      }
      setBrowserPushActive(false);
      void qc.invalidateQueries({ queryKey: ["push-config"] });
      pushToast({ message: "Browser push disabled on this device" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Could not disable push notifications",
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    try {
      await apiFetch("/api/v1/push/test", { method: "POST" });
      pushToast({ variant: "success", message: "Test push sent" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to send test push",
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/me", {
        method: "DELETE",
        body: JSON.stringify({ confirm_email: confirmDeleteEmail.trim() }),
      });
      window.location.href = "/login";
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Could not delete account",
      });
    }
  };

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Settings</h1>
        <p className="text-xs text-[#71717A]">
          Profile preferences, notification channels, extension tokens, and privacy controls
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Profile &amp; reminder preferences</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleProfileSave} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Display name</Label>
                    <Input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>IANA Timezone</Label>
                    <Input
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Follow-up after (days)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={60}
                      value={followupDays}
                      onChange={(e) => setFollowupDays(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Stale threshold (days)</Label>
                    <Input
                      type="number"
                      min={7}
                      max={180}
                      value={staleDays}
                      onChange={(e) => setStaleDays(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Daily digest hour (0–23)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={23}
                      value={digestHour}
                      onChange={(e) => setDigestHour(Number(e.target.value))}
                    />
                  </div>
                  <div className="flex items-center gap-2.5 pt-5">
                    <Switch
                      id="digest-enabled"
                      checked={digestEnabled}
                      onCheckedChange={setDigestEnabled}
                    />
                    <Label htmlFor="digest-enabled" className="cursor-pointer text-sm text-zinc-200">
                      Enable daily digest
                    </Label>
                  </div>
                </div>
                <Button type="submit">Save preferences</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle>Security</CardTitle>
              <Button variant="link" size="sm" onClick={() => void logoutAll()} className="text-zinc-400">
                Sign out all devices
              </Button>
            </CardHeader>
            <CardContent>
              {user?.auth_provider === "neon" ? (
                <p className="text-xs text-zinc-400">
                  Account sign-in and verification are managed via Neon Auth. Extension tokens,
                  calendar feeds, and sessions can still be managed here.
                </p>
              ) : (
                <form onSubmit={handlePasswordChange} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                    />
                    <Input
                      type="password"
                      required
                      minLength={10}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 10 chars)"
                    />
                  </div>
                  <Button type="submit" variant="outline">
                    Change password
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardContent className="p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold">Calendar ICS feed</h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Subscribe in Google Calendar. Rotating invalidates any previous URL.
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <Button variant="outline" onClick={() => void handleRotateCalendar()}>
                    Generate / Rotate ICS URL
                  </Button>
                </div>
                {calendarUrl && (
                  <code className="mt-2 block break-all rounded-md border border-zinc-800 bg-black p-2.5 text-xs text-zinc-100">
                    {calendarUrl}
                  </code>
                )}
              </div>

              <Separator />

              <div>
                <h2 className="text-sm font-semibold">Telegram notifications</h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Status: {user?.telegram_linked ? "Linked" : "Not linked"}
                </p>
                <div className="mt-2.5 flex gap-2">
                  <Button variant="outline" onClick={() => void handleGenerateTelegramCode()}>
                    Connect Telegram
                  </Button>
                  {user?.telegram_linked && (
                    <Button
                      variant="outline"
                      onClick={() => void handleUnlinkTelegram()}
                      className="border-red-500/30 text-red-300"
                    >
                      Unlink
                    </Button>
                  )}
                </div>
                {telegramCode && (
                  <div className="mt-2 rounded-md border border-zinc-800 bg-black p-3 text-xs space-y-1">
                    <p>
                      Send this command to{" "}
                      <strong>@{telegramCode.bot_username || "your_jobtrail_bot"}</strong> within 15
                      minutes:
                    </p>
                    <code className="block font-mono text-zinc-100">/start {telegramCode.code}</code>
                  </div>
                )}
              </div>

              <Separator />

              <div>
                <h2 className="text-sm font-semibold">Browser Web Push (PWA)</h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {!isWebPushSupported()
                    ? "Not supported in this browser."
                    : pushConfigQuery.data && !pushConfigQuery.data.enabled
                      ? "Not configured on server (set VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY)."
                      : `Subscribed devices: ${pushConfigQuery.data?.subscribed_count ?? 0}${
                          browserPushActive ? " · Active on this browser" : ""
                        }`}
                </p>
                {isWebPushSupported() && pushConfigQuery.data?.enabled && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {!browserPushActive ? (
                      <Button
                        variant="outline"
                        disabled={pushBusy}
                        onClick={() => void handleEnablePush()}
                      >
                        Enable browser push
                      </Button>
                    ) : (
                      <>
                        <Button
                          variant="outline"
                          disabled={pushBusy}
                          onClick={() => void handleTestPush()}
                        >
                          Send test push
                        </Button>
                        <Button
                          variant="outline"
                          disabled={pushBusy}
                          onClick={() => void handleDisablePush()}
                          className="border-red-500/30 text-red-300"
                        >
                          Disable on this browser
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Extension personal access tokens</CardTitle>
              <p className="text-xs text-zinc-400">
                Or use the <a href="/capture" className="text-zinc-100 underline">/capture</a> page
                directly as a PWA share target or bookmarklet.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={handleCreateToken} className="flex gap-2">
                <Input
                  value={tokenName}
                  onChange={(e) => setTokenName(e.target.value)}
                  placeholder="Token name (e.g. Chrome Laptop)"
                  className="flex-1"
                />
                <Button type="submit">Generate token</Button>
              </form>

              {createdTokenSecret && (
                <Alert variant="default" className="border-emerald-500/40 bg-emerald-950/30 flex-col items-start">
                  <p className="font-semibold text-emerald-200">
                    Copy this token now — it will not be shown again:
                  </p>
                  <code className="mt-1 block break-all font-mono text-[#FAFAFA]">
                    {createdTokenSecret}
                  </code>
                </Alert>
              )}

              <ul className="divide-y divide-zinc-800/80 text-sm">
                {(tokensQuery.data?.items ?? []).map((t) => (
                  <li key={t.id} className="flex items-center justify-between py-2">
                    <div>
                      <div className="font-medium">{t.name}</div>
                      <div className="text-xs text-zinc-400">
                        Scopes: {t.scopes.join(", ")} · Created {formatShortDate(t.created_at)}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Revoke ${t.name}`}
                      onClick={() => void handleRevokeToken(t.id)}
                      className="text-zinc-400 hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Storage &amp; Privacy</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-zinc-400">
              {usageQuery.data && (
                <p className="tabular-nums">
                  Applications: {usageQuery.data.applications} · Estimated storage:{" "}
                  {(usageQuery.data.estimated_bytes / (1024 * 1024)).toFixed(2)} MB / 1024 MB (
                  {(usageQuery.data.usage_ratio * 100).toFixed(1)}%)
                </p>
              )}
              <p>
                Data is hosted on Vercel, Render, Neon Postgres, and GitHub (encrypted weekly backups
                retained up to 90 days; Telegram only if linked). Job descriptions and notes are never
                sent to third-party AI services.
              </p>
            </CardContent>
          </Card>

          <Card className="border-red-500/30">
            <CardHeader>
              <CardTitle className="text-red-300">Danger zone — Delete account</CardTitle>
              <p className="text-xs text-zinc-400">
                Type <strong>{user?.email}</strong> to permanently delete your account and all owned
                data.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleDeleteAccount} className="flex flex-wrap gap-2">
                <Input
                  type="email"
                  required
                  value={confirmDeleteEmail}
                  onChange={(e) => setConfirmDeleteEmail(e.target.value)}
                  placeholder={user?.email}
                  className="flex-1"
                />
                <Button type="submit" variant="destructive">
                  Delete account
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
