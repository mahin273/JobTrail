import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "../../api/client.js";
import { useApiTokens, useUpdateMe, useUsage } from "../../api/hooks.js";
import { useToast } from "../../components/Toast.js";
import { useAuth } from "../../features/auth/AuthProvider.js";
import { formatShortDate } from "../../lib/dates.js";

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
          <form
            onSubmit={handleProfileSave}
            className="jt-panel rounded-2xl p-5 space-y-4"
          >
        <h2 className="text-sm font-semibold">Profile &amp; reminder preferences</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-[#A1A1AA]">Display name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA]">IANA Timezone</label>
            <input
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA]">Follow-up after (days)</label>
            <input
              type="number"
              min={1}
              max={60}
              value={followupDays}
              onChange={(e) => setFollowupDays(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA]">Stale threshold (days)</label>
            <input
              type="number"
              min={7}
              max={180}
              value={staleDays}
              onChange={(e) => setStaleDays(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA]">Daily digest hour (0–23)</label>
            <input
              type="number"
              min={0}
              max={23}
              value={digestHour}
              onChange={(e) => setDigestHour(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 pt-5 text-sm">
            <input
              type="checkbox"
              checked={digestEnabled}
              onChange={(e) => setDigestEnabled(e.target.checked)}
            />
            Enable daily digest
          </label>
        </div>
        <button
          type="submit"
          className="jt-btn-primary rounded-lg px-4 py-1.5 text-xs"
        >
          Save preferences
        </button>
      </form>

      {/* Security & Password */}
      <form
        onSubmit={handlePasswordChange}
        className="jt-panel rounded-2xl p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Security</h2>
          <button
            type="button"
            onClick={() => void logoutAll()}
            className="text-xs text-[#A1A1AA] hover:text-[#FAFAFA] underline"
          >
            Sign out all devices
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="jt-input rounded-lg px-3 py-1.5 text-sm"
          />
          <input
            type="password"
            required
            minLength={10}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 10 chars)"
            className="jt-input rounded-lg px-3 py-1.5 text-sm"
          />
        </div>
        <button
          type="submit"
          className="jt-btn-secondary rounded-lg px-3.5 py-1.5 text-xs"
        >
          Change password
        </button>
      </form>
        </div>

        <div className="space-y-6">
          {/* Calendar ICS & Telegram */}
          <div className="jt-panel rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold">Calendar ICS feed</h2>
          <p className="mt-0.5 text-xs text-[#A1A1AA]">
            Subscribe in Google Calendar. Rotating invalidates any previous URL.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRotateCalendar()}
              className="rounded-lg border border-[#27272A] px-3 py-1.5 text-xs hover:bg-[#18181B]"
            >
              Generate / Rotate ICS URL
            </button>
          </div>
          {calendarUrl && (
            <code className="mt-2 block break-all rounded-lg border border-[#27272A] bg-[#09090B] p-2.5 text-xs text-[#B7F34A]">
              {calendarUrl}
            </code>
          )}
        </div>

        <div className="border-t border-[#27272A] pt-4">
          <h2 className="text-sm font-semibold">Telegram notifications</h2>
          <p className="mt-0.5 text-xs text-[#A1A1AA]">
            Status: {user?.telegram_linked ? "Linked" : "Not linked"}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void handleGenerateTelegramCode()}
              className="rounded-lg border border-[#27272A] px-3 py-1.5 text-xs hover:bg-[#18181B]"
            >
              Connect Telegram
            </button>
            {user?.telegram_linked && (
              <button
                type="button"
                onClick={() => void handleUnlinkTelegram()}
                className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-300"
              >
                Unlink
              </button>
            )}
          </div>
          {telegramCode && (
            <div className="mt-2 rounded-lg border border-[#27272A] bg-[#09090B] p-3 text-xs space-y-1">
              <p>
                Send this command to{" "}
                <strong>@{telegramCode.bot_username || "your_jobtrail_bot"}</strong> within 15
                minutes:
              </p>
              <code className="block font-mono text-[#B7F34A]">/start {telegramCode.code}</code>
            </div>
          )}
        </div>
      </div>

      {/* Personal Access Tokens */}
      <div className="jt-panel rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold">Extension personal access tokens</h2>
        <p className="text-xs text-[#A1A1AA]">
          Or use the <a href="/capture" className="text-[#B7F34A] underline">/capture</a> page
          directly as a PWA share target or bookmarklet.
        </p>
        <form onSubmit={handleCreateToken} className="flex gap-2">
          <input
            value={tokenName}
            onChange={(e) => setTokenName(e.target.value)}
            placeholder="Token name (e.g. Chrome Laptop)"
            className="flex-1 rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="jt-btn-primary rounded-lg px-3.5 py-1.5 text-xs"
          >
            Generate token
          </button>
        </form>

        {createdTokenSecret && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs">
            <p className="font-semibold text-emerald-200">
              Copy this token now — it will not be shown again:
            </p>
            <code className="mt-1 block break-all font-mono text-[#FAFAFA]">
              {createdTokenSecret}
            </code>
          </div>
        )}

        <ul className="divide-y divide-[#27272A] text-sm">
          {(tokensQuery.data?.items ?? []).map((t) => (
            <li key={t.id} className="flex items-center justify-between py-2">
              <div>
                <div className="font-medium">{t.name}</div>
                <div className="text-xs text-[#A1A1AA]">
                  Scopes: {t.scopes.join(", ")} · Created {formatShortDate(t.created_at)}
                </div>
              </div>
              <button
                type="button"
                aria-label={`Revoke ${t.name}`}
                onClick={() => void handleRevokeToken(t.id)}
                className="text-[#A1A1AA] hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Usage & Privacy */}
      <div className="jt-panel rounded-2xl p-5 space-y-2 text-xs text-[#A1A1AA]">
        <h2 className="text-sm font-semibold text-[#FAFAFA]">Storage &amp; Privacy</h2>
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
      </div>

      {/* Danger zone */}
      <form
        onSubmit={handleDeleteAccount}
        className="jt-panel rounded-2xl border-red-500/30 p-5 space-y-3"
      >
        <h2 className="text-sm font-semibold text-red-300">Danger zone — Delete account</h2>
        <p className="text-xs text-[#A1A1AA]">
          Type <strong>{user?.email}</strong> to permanently delete your account and all owned data.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            type="email"
            required
            value={confirmDeleteEmail}
            onChange={(e) => setConfirmDeleteEmail(e.target.value)}
            placeholder={user?.email}
            className="flex-1 rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
          >
            Delete account
          </button>
        </div>
      </form>
        </div>
      </div>
    </div>
  );
}
