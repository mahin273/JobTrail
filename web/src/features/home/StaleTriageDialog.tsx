import type { ApplicationSummary } from "@jobtrail/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, BellPlus, Ghost } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client.js";
import { useArchiveApplication, useChangeApplicationStatus } from "../../api/hooks.js";
import { StatusBadge } from "../../components/StatusBadge.js";
import { useToast } from "../../components/Toast.js";
import { Button } from "../../components/ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog.js";
import { daysSince } from "../../lib/dates.js";

export function StaleTriageDialog({
  open,
  onClose,
  staleApps,
  staleDays,
}: {
  open: boolean;
  onClose: () => void;
  staleApps: ApplicationSummary[];
  staleDays: number;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const changeStatus = useChangeApplicationStatus();
  const archiveApp = useArchiveApplication();

  const handleFollowUp = async (app: ApplicationSummary) => {
    setBusyId(app.id);
    try {
      const due = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
      await apiFetch("/api/v1/reminders", {
        method: "POST",
        body: JSON.stringify({
          application_id: app.id,
          title: `Follow up — ${app.company_name_snapshot}`,
          due_at: due,
          kind: "custom",
        }),
      });
      await apiFetch(`/api/v1/applications/${app.id}/touch`, { method: "POST" });
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["reminders"] });
      pushToast({
        variant: "success",
        message: `Scheduled follow-up for ${app.company_name_snapshot} in 3 days`,
      });
    } catch {
      pushToast({ variant: "error", message: "Failed to schedule follow-up" });
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkGhosted = async (app: ApplicationSummary) => {
    setBusyId(app.id);
    try {
      await changeStatus.mutateAsync({ id: app.id, to: "ghosted" });
      pushToast({ message: `Marked ${app.company_name_snapshot} as Ghosted` });
    } catch {
      pushToast({ variant: "error", message: "Failed to update status" });
    } finally {
      setBusyId(null);
    }
  };

  const handleArchive = async (app: ApplicationSummary) => {
    setBusyId(app.id);
    try {
      await archiveApp.mutateAsync({ id: app.id, archived: true });
      pushToast({ message: `Archived ${app.company_name_snapshot}` });
    } catch {
      pushToast({ variant: "error", message: "Failed to archive application" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader className="border-b border-zinc-800 pb-3">
          <DialogTitle>Review stale applications</DialogTitle>
          <DialogDescription>
            Active applications untouched for {staleDays}+ days. Choose how to handle each one.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 max-h-[60vh] overflow-y-auto space-y-2.5 pr-1">
          {staleApps.length === 0 ? (
            <div className="rounded-md border border-dashed border-zinc-800 bg-black p-6 text-center text-xs text-zinc-400">
              All stale applications have been triaged.
            </div>
          ) : (
            staleApps.map((app) => {
              const quietDays = daysSince(app.last_activity_at);
              const disabled = busyId === app.id;
              return (
                <div
                  key={app.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-800 bg-black p-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/applications/${app.id}`}
                        onClick={onClose}
                        className="truncate text-sm font-medium text-zinc-100 hover:underline"
                      >
                        {app.company_name_snapshot} — {app.title}
                      </Link>
                      <StatusBadge status={app.status} />
                    </div>
                    <div className="text-xs text-zinc-400 tabular-nums">
                      Quiet for {quietDays} days
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={disabled}
                      onClick={() => void handleFollowUp(app)}
                    >
                      <BellPlus className="h-3.5 w-3.5 text-emerald-400" />
                      Follow up (3d)
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={disabled}
                      onClick={() => void handleMarkGhosted(app)}
                    >
                      <Ghost className="h-3.5 w-3.5 text-zinc-400" />
                      Ghosted
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      onClick={() => void handleArchive(app)}
                      title="Archive"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
