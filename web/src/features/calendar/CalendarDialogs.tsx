import {
  type ApplicationSummary,
  type Interview,
  InterviewKindSchema,
  InterviewModeSchema,
  type Reminder,
  ReminderKindSchema,
} from "@jobtrail/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "../../api/client.js";
import { useToast } from "../../components/Toast.js";
import { Button } from "../../components/ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog.js";
import { Input } from "../../components/ui/input.js";
import { Label } from "../../components/ui/label.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select.js";
import { Textarea } from "../../components/ui/textarea.js";

interface ScheduleInterviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applications: ApplicationSummary[];
  defaultDateKey: string;
  userTimeZone?: string;
}

export function ScheduleInterviewDialog({
  open,
  onOpenChange,
  applications,
  defaultDateKey,
  userTimeZone,
}: ScheduleInterviewDialogProps) {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [appId, setAppId] = useState("");
  const [roundNo, setRoundNo] = useState(1);
  const [kind, setKind] = useState<Interview["kind"]>("technical");
  const [dateTime, setDateTime] = useState(`${defaultDateKey}T10:00`);
  const [mode, setMode] = useState<"video" | "phone" | "onsite">("video");
  const [durationMin, setDurationMin] = useState(60);
  const [locationOrLink, setLocationOrLink] = useState("");
  const [prepNotes, setPrepNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDateTime(`${defaultDateKey}T10:00`);
    setAppId((prev) => prev || applications[0]?.id || "");
  }, [open, defaultDateKey, applications]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!appId || !dateTime) return;
    setSubmitting(true);
    try {
      const iso = new Date(dateTime).toISOString();
      await apiFetch<Interview>(`/api/v1/applications/${appId}/interviews`, {
        method: "POST",
        body: JSON.stringify({
          round_no: Number(roundNo) || 1,
          kind,
          scheduled_at: iso,
          timezone: userTimeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          duration_min: Number(durationMin) || 60,
          mode,
          location_or_link: locationOrLink.trim(),
          prep_notes: prepNotes.trim(),
        }),
      });
      void qc.invalidateQueries({ queryKey: ["interviews"] });
      void qc.invalidateQueries({ queryKey: ["reminders"] });
      void qc.invalidateQueries({ queryKey: ["application", appId] });
      void qc.invalidateQueries({ queryKey: ["applications"] });
      pushToast({ variant: "success", message: "Interview scheduled" });
      setLocationOrLink("");
      setPrepNotes("");
      onOpenChange(false);
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to schedule interview",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Schedule interview</DialogTitle>
          <DialogDescription>
            Attach an interview round to an application. Auto-reminders and ICS feed update automatically.
          </DialogDescription>
        </DialogHeader>

        {applications.length === 0 ? (
          <p className="py-4 text-xs text-zinc-400">
            Create an application first using + Add before scheduling an interview.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div className="space-y-1.5">
              <Label>Application</Label>
              <Select value={appId} onValueChange={setAppId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose application" />
                </SelectTrigger>
                <SelectContent>
                  {applications.map((app) => (
                    <SelectItem key={app.id} value={app.id}>
                      {app.company_name_snapshot} — {app.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Kind</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as Interview["kind"])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {InterviewKindSchema.options.map((opt) => (
                      <SelectItem key={opt} value={opt}>
                        {opt.replace(/_/g, " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Date &amp; time</Label>
                <Input
                  type="datetime-local"
                  required
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Round</Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={roundNo}
                  onChange={(e) => setRoundNo(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Mode</Label>
                <Select
                  value={mode}
                  onValueChange={(v) => setMode(v as "video" | "phone" | "onsite")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {InterviewModeSchema.options.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Duration (min)</Label>
                <Input
                  type="number"
                  min={5}
                  max={600}
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Meeting link or address</Label>
              <Input
                value={locationOrLink}
                onChange={(e) => setLocationOrLink(e.target.value)}
                placeholder="https://meet.google.com/..."
              />
            </div>

            <div className="space-y-1.5">
              <Label>Prep notes</Label>
              <Textarea
                rows={2}
                value={prepNotes}
                onChange={(e) => setPrepNotes(e.target.value)}
                placeholder="Topics to review, interviewer names..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !appId}>
                {submitting ? "Saving..." : "Save interview"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface AddReminderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applications: ApplicationSummary[];
  defaultDateKey: string;
}

export function AddReminderDialog({
  open,
  onOpenChange,
  applications,
  defaultDateKey,
}: AddReminderDialogProps) {
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Reminder["kind"]>("follow_up");
  const [appId, setAppId] = useState("__none__");
  const [dueAt, setDueAt] = useState(`${defaultDateKey}T09:00`);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDueAt(`${defaultDateKey}T09:00`);
  }, [open, defaultDateKey]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueAt) return;
    setSubmitting(true);
    try {
      await apiFetch<Reminder>("/api/v1/reminders", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          kind,
          application_id: appId === "__none__" ? null : appId,
          due_at: new Date(dueAt).toISOString(),
        }),
      });
      void qc.invalidateQueries({ queryKey: ["reminders"] });
      void qc.invalidateQueries({ queryKey: ["applications"] });
      pushToast({ variant: "success", message: "Reminder scheduled" });
      setTitle("");
      setAppId("__none__");
      onOpenChange(false);
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to add reminder",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add reminder</DialogTitle>
          <DialogDescription>
            Schedule a follow-up, deadline check, or custom reminder on your calendar.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label>Title</Label>
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Follow up with recruiter"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as Reminder["kind"])}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ReminderKindSchema.options.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {opt.replace(/_/g, " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Due date &amp; time</Label>
              <Input
                type="datetime-local"
                required
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Linked application (optional)</Label>
            <Select value={appId} onValueChange={setAppId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">No linked application</SelectItem>
                {applications.map((app) => (
                  <SelectItem key={app.id} value={app.id}>
                    {app.company_name_snapshot} — {app.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !title.trim()}>
              {submitting ? "Saving..." : "Save reminder"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
