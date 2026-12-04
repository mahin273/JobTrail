import {
  ApplicationStatusSchema,
  ContactRelationshipSchema,
  InterviewKindSchema,
  InterviewModeSchema,
  type ApplicationStatus,
  type Contact,
  type DocumentLink,
  type Interview,
  type Reminder,
} from "@jobtrail/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Hand,
  Pencil,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiFetch } from "../../api/client.js";
import {
  useAddNote,
  useApplication,
  useArchiveApplication,
  useChangeApplicationStatus,
  useDeleteApplication,
  useDeleteNote,
  useReplaceApplicationTags,
  useTouchApplication,
  useUpdateApplication,
} from "../../api/hooks.js";
import { CompanyAvatar } from "../../components/CompanyAvatar.js";
import { ConfirmDialog } from "../../components/ConfirmDialog.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { StatusBadge } from "../../components/StatusBadge.js";
import { useToast } from "../../components/Toast.js";
import { useAuth } from "../../features/auth/AuthProvider.js";
import { formatDateTime, formatShortDate } from "../../lib/dates.js";
import { isTypingTarget } from "../../lib/keyboard.js";
import { isSafeHttpUrl } from "../../lib/urls.js";

export function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const appQuery = useApplication(id);
  const changeStatus = useChangeApplicationStatus();
  const updateApp = useUpdateApplication(id ?? "");
  const archiveApp = useArchiveApplication();
  const deleteApp = useDeleteApplication();
  const touchApp = useTouchApplication(id ?? "");
  const addNote = useAddNote(id ?? "");
  const deleteNote = useDeleteNote(id ?? "");
  const replaceTags = useReplaceApplicationTags(id ?? "");

  const docsQuery = useQuery({
    queryKey: ["documents"],
    queryFn: () => apiFetch<{ items: DocumentLink[] }>("/api/v1/documents"),
  });
  const contactsQuery = useQuery({
    queryKey: ["contacts", ""],
    queryFn: () => apiFetch<{ items: Contact[] }>("/api/v1/contacts?limit=200"),
  });

  const [jdOpen, setJdOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showAddInterview, setShowAddInterview] = useState(false);
  const [showAddReminder, setShowAddReminder] = useState(false);
  const [remTitle, setRemTitle] = useState("");
  const [remDue, setRemDue] = useState("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [noteInput, setNoteInput] = useState("");
  const [tagsInput, setTagsInput] = useState("");

  // Edit form fields
  const [editTitle, setEditTitle] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editPriority, setEditPriority] = useState(2);
  const [editDeadline, setEditDeadline] = useState("");
  const [editResumeId, setEditResumeId] = useState("");
  const [editCoverId, setEditCoverId] = useState("");
  const [editJd, setEditJd] = useState("");

  // Interview form fields
  const [ivRound, setIvRound] = useState(1);
  const [ivKind, setIvKind] = useState<Interview["kind"]>("technical");
  const [ivDateTime, setIvDateTime] = useState("");
  const [ivDuration, setIvDuration] = useState(60);
  const [ivMode, setIvMode] = useState<"video" | "phone" | "onsite">("video");
  const [ivLocationOrLink, setIvLocationOrLink] = useState("");
  const [ivPrepNotes, setIvPrepNotes] = useState("");

  // Contact link picker
  const [selectedContactId, setSelectedContactId] = useState("");
  const [selectedRelationship, setSelectedRelationship] = useState("recruiter");

  const app = appQuery.data;

  useEffect(() => {
    if (app) {
      setEditTitle(app.title);
      setEditLocation(app.location);
      setEditUrl(app.job_url);
      setEditPriority(app.priority);
      setEditDeadline(app.deadline_on ?? "");
      setEditResumeId(app.resume_document_id ?? "");
      setEditCoverId(app.cover_letter_document_id ?? "");
      setEditJd(app.job_description);
      setTagsInput(app.tags.map((t) => t.name).join(", "));
      setIvRound(((app.interviews?.length ?? 0) + 1));
    }
  }, [app]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "e") {
        e.preventDefault();
        setEditing((v) => !v);
      } else if (e.key === "i") {
        e.preventDefault();
        setShowAddInterview((v) => !v);
      } else if (e.key === "r") {
        e.preventDefault();
        setShowAddReminder((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (appQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-xl border border-[#27272A] bg-[#111114]" />
        <div className="h-64 animate-pulse rounded-xl border border-[#27272A] bg-[#111114]" />
      </div>
    );
  }

  if (appQuery.isError || !app) {
    return (
      <div className="rounded-xl border border-[#27272A] bg-[#111114] p-6 text-sm">
        <p className="text-[#A1A1AA]">Application not found or failed to load.</p>
        <Link to="/applications" className="mt-3 inline-block text-[#B7F34A] hover:underline">
          ← Back to applications
        </Link>
      </div>
    );
  }

  const handleStatusChange = async (to: ApplicationStatus) => {
    try {
      await changeStatus.mutateAsync({ id: app.id, to });
      pushToast({ variant: "success", message: `Status changed to ${to}` });
    } catch {
      pushToast({ variant: "error", message: "Failed to update status" });
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await updateApp.mutateAsync({
        title: editTitle.trim(),
        location: editLocation.trim(),
        job_url: editUrl.trim(),
        priority: editPriority,
        deadline_on: editDeadline || null,
        resume_document_id: editResumeId || null,
        cover_letter_document_id: editCoverId || null,
        job_description: editJd,
      });
      setEditing(false);
      pushToast({ variant: "success", message: "Application updated" });
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to save changes",
      });
    }
  };

  const handleSaveTags = async (e: FormEvent) => {
    e.preventDefault();
    const list = tagsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await replaceTags.mutateAsync(list);
      pushToast({ variant: "success", message: "Tags updated" });
    } catch {
      pushToast({ variant: "error", message: "Failed to update tags" });
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    try {
      await addNote.mutateAsync(noteInput.trim());
      setNoteInput("");
      pushToast({ variant: "success", message: "Note added" });
    } catch {
      pushToast({ variant: "error", message: "Failed to add note" });
    }
  };

  const handleAddInterview = async (e: FormEvent) => {
    e.preventDefault();
    if (!ivDateTime) return;
    try {
      const iso = new Date(ivDateTime).toISOString();
      const created = await apiFetch<Interview>(`/api/v1/applications/${app.id}/interviews`, {
        method: "POST",
        body: JSON.stringify({
          round_no: Number(ivRound) || 1,
          kind: ivKind,
          scheduled_at: iso,
          timezone: user?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          duration_min: Number(ivDuration) || 60,
          mode: ivMode,
          location_or_link: ivLocationOrLink.trim(),
          prep_notes: ivPrepNotes.trim(),
        }),
      });
      setShowAddInterview(false);
      setIvDateTime("");
      setIvLocationOrLink("");
      setIvPrepNotes("");
      void qc.invalidateQueries({ queryKey: ["application", app.id] });
      void qc.invalidateQueries({ queryKey: ["interviews"] });

      if (created.suggest_status_interviewing) {
        pushToast({
          message: "Interview scheduled. Move status to Interviewing?",
          actionLabel: "Move",
          onAction: () => {
            void changeStatus.mutateAsync({ id: app.id, to: "interviewing" });
          },
        });
      } else {
        pushToast({ variant: "success", message: "Interview scheduled" });
      }
    } catch (err) {
      pushToast({
        variant: "error",
        message: err instanceof Error ? err.message : "Failed to schedule interview",
      });
    }
  };

  const handleDeleteInterview = async (interviewId: string) => {
    await apiFetch(`/api/v1/interviews/${interviewId}`, { method: "DELETE" });
    void qc.invalidateQueries({ queryKey: ["application", app.id] });
    void qc.invalidateQueries({ queryKey: ["interviews"] });
    pushToast({ variant: "success", message: "Interview removed" });
  };

  const handleLinkContact = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedContactId) return;
    const current = (app.contacts ?? []).map((c) => ({
      contact_id: c.id,
      relationship: c.relationship,
    }));
    const filtered = current.filter((c) => c.contact_id !== selectedContactId);
    filtered.push({ contact_id: selectedContactId, relationship: selectedRelationship });

    await apiFetch(`/api/v1/applications/${app.id}/contacts`, {
      method: "PUT",
      body: JSON.stringify({ contacts: filtered }),
    });
    setSelectedContactId("");
    void qc.invalidateQueries({ queryKey: ["application", app.id] });
    pushToast({ variant: "success", message: "Contact linked" });
  };

  const handleDeleteConfirm = async () => {
    try {
      await deleteApp.mutateAsync(app.id);
      pushToast({ variant: "success", message: "Application permanently deleted" });
      navigate("/applications", { replace: true });
    } catch {
      pushToast({ variant: "error", message: "Failed to delete application" });
    }
  };

  const resumes = (docsQuery.data?.items ?? []).filter((d) => d.kind === "resume");
  const coverLetters = (docsQuery.data?.items ?? []).filter((d) => d.kind === "cover_letter");
  const interviews = (app.interviews ?? []) as unknown as Interview[];
  const reminders = ((app.reminders ?? []) as unknown as Reminder[]).filter((r) => !r.done_at);

  const handleAddAppReminder = async (e: FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remDue) return;
    await apiFetch("/api/v1/reminders", {
      method: "POST",
      body: JSON.stringify({
        application_id: app.id,
        title: remTitle.trim(),
        due_at: new Date(remDue).toISOString(),
        kind: "custom",
      }),
    });
    setRemTitle("");
    setRemDue("");
    setShowAddReminder(false);
    void qc.invalidateQueries({ queryKey: ["application", app.id] });
    void qc.invalidateQueries({ queryKey: ["reminders"] });
    pushToast({ variant: "success", message: "Reminder added" });
  };

  const handleReminderAction = async (
    reminderId: string,
    action: "done" | "dismiss" | "snooze",
  ) => {
    if (action === "snooze") {
      await apiFetch(`/api/v1/reminders/${reminderId}/snooze`, {
        method: "POST",
        body: JSON.stringify({ preset: "1d" }),
      });
    } else {
      await apiFetch(`/api/v1/reminders/${reminderId}/${action}`, { method: "POST" });
    }
    void qc.invalidateQueries({ queryKey: ["application", app.id] });
    void qc.invalidateQueries({ queryKey: ["reminders"] });
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      {/* Header */}
      <div className="jt-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <CompanyAvatar name={app.company_name_snapshot} size="lg" />
            <div>
              <Link
                to="/applications"
                className="inline-flex items-center gap-1 text-xs text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Link>
              <h1 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                {app.company_name_snapshot} — {app.title}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs text-[#A1A1AA] tabular-nums">
                <StatusBadge status={app.status} compact />
                <PriorityDot priority={app.priority} />
                {app.work_mode && (
                  <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[11px]">
                    {app.work_mode}
                  </span>
                )}
                {app.location && <span>{app.location}</span>}
                <span>Source: {app.source}</span>
                <span>Applied: {formatShortDate(app.applied_on)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Change status"
              value={app.status}
              onChange={(e) => void handleStatusChange(e.target.value as ApplicationStatus)}
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs font-medium text-[#FAFAFA]"
            >
              {ApplicationStatusSchema.options.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] px-2.5 py-1.5 text-xs text-[#FAFAFA] hover:bg-[#18181B]"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>

            <button
              type="button"
              onClick={() => setShowAddInterview((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] px-2.5 py-1.5 text-xs text-[#FAFAFA] hover:bg-[#18181B]"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              Add interview
            </button>

            <button
              type="button"
              onClick={() => void touchApp.mutateAsync()}
              className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] px-2.5 py-1.5 text-xs text-[#FAFAFA] hover:bg-[#18181B]"
              title="Mark as active today"
            >
              <Hand className="h-3.5 w-3.5" />
              Touch
            </button>

            <button
              type="button"
              onClick={() =>
                void archiveApp.mutateAsync({ id: app.id, archived: !app.archived_at })
              }
              className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] px-2.5 py-1.5 text-xs text-[#FAFAFA] hover:bg-[#18181B]"
            >
              <Archive className="h-3.5 w-3.5" />
              {app.archived_at ? "Unarchive" : "Archive"}
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>

            {app.job_url && isSafeHttpUrl(app.job_url) && (
              <a
                href={app.job_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#B7F34A] hover:underline"
              >
                Open job link
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>

        {editing && (
          <form onSubmit={handleSaveEdit} className="mt-4 space-y-3 border-t border-[#27272A] pt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-[#A1A1AA]">Role title</label>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA]">Location</label>
                <input
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs text-[#A1A1AA]">Job URL</label>
                <input
                  type="url"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA]">Priority</label>
                <select
                  value={editPriority}
                  onChange={(e) => setEditPriority(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
                >
                  <option value={1}>P1</option>
                  <option value={2}>P2</option>
                  <option value={3}>P3</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA]">Deadline</label>
                <input
                  type="date"
                  value={editDeadline}
                  onChange={(e) => setEditDeadline(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-[#A1A1AA]">Resume version</label>
                <select
                  value={editResumeId}
                  onChange={(e) => setEditResumeId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
                >
                  <option value="">None</option>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA]">Cover letter version</label>
                <select
                  value={editCoverId}
                  onChange={(e) => setEditCoverId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
                >
                  <option value="">None</option>
                  {coverLetters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA]">Job description snapshot</label>
              <textarea
                rows={5}
                value={editJd}
                onChange={(e) => setEditJd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-lg border border-[#27272A] px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateApp.isPending}
                className="rounded-lg bg-[#B7F34A] px-3 py-1.5 text-xs font-semibold text-[#09090B]"
              >
                Save changes
              </button>
            </div>
          </form>
        )}

        {showAddInterview && (
          <form
            onSubmit={handleAddInterview}
            className="mt-4 space-y-3 border-t border-[#27272A] pt-4"
          >
            <h3 className="text-xs font-semibold uppercase text-[#A1A1AA]">Schedule interview</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <input
                type="number"
                min={1}
                max={20}
                value={ivRound}
                onChange={(e) => setIvRound(Number(e.target.value))}
                placeholder="Round"
                className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
              />
              <select
                value={ivKind}
                onChange={(e) => setIvKind(e.target.value as Interview["kind"])}
                className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
              >
                {InterviewKindSchema.options.map((k) => (
                  <option key={k} value={k}>
                    {k.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                required
                value={ivDateTime}
                onChange={(e) => setIvDateTime(e.target.value)}
                className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
              />
              <select
                value={ivMode}
                onChange={(e) => setIvMode(e.target.value as "video" | "phone" | "onsite")}
                className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-sm"
              >
                {InterviewModeSchema.options.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                value={ivLocationOrLink}
                onChange={(e) => setIvLocationOrLink(e.target.value)}
                placeholder="Meeting link or address"
                className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
              />
              <input
                type="number"
                min={5}
                max={600}
                value={ivDuration}
                onChange={(e) => setIvDuration(Number(e.target.value))}
                placeholder="Duration (min)"
                className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
              />
            </div>
            <textarea
              rows={2}
              value={ivPrepNotes}
              onChange={(e) => setIvPrepNotes(e.target.value)}
              placeholder="Prep notes…"
              className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddInterview(false)}
                className="rounded-lg border border-[#27272A] px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#B7F34A] px-3 py-1.5 text-xs font-semibold text-[#09090B]"
              >
                Save interview
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Two-column body */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left: Overview, Contacts, JD snapshot, Notes */}
        <div className="space-y-4">
          <div className="jt-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.07em] text-[#A1A1AA]">
              Overview
            </h2>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <span className="text-xs text-[#A1A1AA]">Salary: </span>
                <span className="tabular-nums">
                  {app.salary_min != null || app.salary_max != null
                    ? `${app.salary_min ?? "?"}–${app.salary_max ?? "?"} ${app.salary_currency ?? ""}/${app.salary_period ?? ""}`
                    : "—"}
                </span>
              </div>
              <div>
                <span className="text-xs text-[#A1A1AA]">Deadline: </span>
                <span className="tabular-nums">{formatShortDate(app.deadline_on)}</span>
              </div>
              <div>
                <span className="text-xs text-[#A1A1AA]">Resume: </span>
                <span>{app.resume_document?.label ?? "—"}</span>
              </div>
              <div>
                <span className="text-xs text-[#A1A1AA]">Cover letter: </span>
                <span>{app.cover_letter_document?.label ?? "—"}</span>
              </div>
            </div>

            <form onSubmit={handleSaveTags} className="flex items-center gap-2 pt-1">
              <input
                aria-label="Application tags"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Tags: typescript, remote"
                className="flex-1 rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg border border-[#27272A] px-2.5 py-1 text-xs hover:bg-[#18181B]"
              >
                Save tags
              </button>
            </form>
          </div>

          <div className="jt-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.07em] text-[#A1A1AA]">
              Linked contacts
            </h2>
            {(app.contacts ?? []).length > 0 && (
              <ul className="space-y-1.5 text-sm">
                {(app.contacts ?? []).map((ct) => (
                  <li key={ct.id} className="flex items-center justify-between text-xs">
                    <span>
                      <strong className="text-[#FAFAFA]">{ct.name}</strong>{" "}
                      <span className="text-[#A1A1AA]">({ct.relationship})</span>
                    </span>
                    {ct.email && <span className="text-[#A1A1AA]">{ct.email}</span>}
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={handleLinkContact} className="flex flex-wrap gap-2">
              <select
                value={selectedContactId}
                onChange={(e) => setSelectedContactId(e.target.value)}
                className="flex-1 min-w-[140px] rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1 text-xs"
              >
                <option value="">Link a contact…</option>
                {(contactsQuery.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={selectedRelationship}
                onChange={(e) => setSelectedRelationship(e.target.value)}
                className="rounded-lg border border-[#27272A] bg-[#09090B] px-2 py-1 text-xs"
              >
                {ContactRelationshipSchema.options.map((r) => (
                  <option key={r} value={r}>
                    {r.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] px-2.5 py-1 text-xs hover:bg-[#18181B]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Link
              </button>
            </form>
          </div>

          <div className="jt-panel rounded-2xl p-5">
            <button
              type="button"
              onClick={() => setJdOpen((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]"
            >
              <span>Job description snapshot</span>
              {jdOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
            {jdOpen && (
              <div className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap text-sm text-[#FAFAFA] leading-relaxed">
                {app.job_description || "No job description saved."}
              </div>
            )}
          </div>

          <div className="jt-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.07em] text-[#A1A1AA]">
              Notes
            </h2>
            <form onSubmit={handleAddNote} className="flex gap-2">
              <input
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Add a note…"
                aria-label="Add a note"
                className="flex-1 rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                disabled={addNote.isPending}
                className="rounded-lg bg-[#B7F34A] px-3 py-1.5 text-xs font-semibold text-[#09090B]"
              >
                Add
              </button>
            </form>
            <ul className="space-y-2">
              {(app.notes ?? []).map((n) => (
                <li
                  key={n.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-[#27272A] bg-[#18181B] p-2.5 text-sm"
                >
                  <div>
                    <p className="whitespace-pre-wrap text-[#FAFAFA]">{n.body}</p>
                    <p className="mt-1 text-[11px] text-[#A1A1AA] tabular-nums">
                      {formatDateTime(n.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete note"
                    onClick={() => void deleteNote.mutateAsync(n.id)}
                    className="text-[#A1A1AA] hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
              {(app.notes ?? []).length === 0 && (
                <li className="text-xs text-[#A1A1AA]">No notes yet.</li>
              )}
            </ul>
          </div>
        </div>

        {/* Right: Interviews + Timeline */}
        <div className="space-y-4">
          <div className="jt-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Interviews
              </h2>
              <button
                type="button"
                onClick={() => setShowAddInterview((v) => !v)}
                className="text-xs text-[#B7F34A] hover:underline"
              >
                + Add
              </button>
            </div>
            {interviews.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">No interviews scheduled yet.</p>
            ) : (
              <ul className="space-y-2">
                {interviews.map((iv) => (
                  <li
                    key={iv.id}
                    className="rounded-lg border border-[#27272A] bg-[#18181B] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#FAFAFA]">
                        Round {iv.round_no} · {iv.kind.replace(/_/g, " ")}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteInterview(iv.id)}
                        aria-label="Delete interview"
                        className="text-[#A1A1AA] hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="text-[#A1A1AA] tabular-nums">
                      {formatDateTime(iv.scheduled_at, iv.timezone)} ({iv.duration_min} min
                      {iv.mode ? `, ${iv.mode}` : ""})
                    </div>
                    {iv.prep_notes && (
                      <p className="whitespace-pre-wrap text-[#FAFAFA]">{iv.prep_notes}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="jt-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.07em] text-[#A1A1AA]">
                Reminders
              </h2>
              <button
                type="button"
                onClick={() => setShowAddReminder((v) => !v)}
                className="text-xs text-[#B7F34A] hover:underline"
              >
                + Add
              </button>
            </div>
            {showAddReminder && (
              <form onSubmit={handleAddAppReminder} className="flex flex-wrap gap-2">
                <input
                  required
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="Follow up with recruiter"
                  className="flex-1 min-w-[140px] rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1 text-xs"
                />
                <input
                  type="datetime-local"
                  required
                  value={remDue}
                  onChange={(e) => setRemDue(e.target.value)}
                  className="rounded-lg border border-[#27272A] bg-[#09090B] px-2 py-1 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#B7F34A] px-2.5 py-1 text-xs font-semibold text-[#09090B]"
                >
                  Save
                </button>
              </form>
            )}
            {reminders.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">No open reminders.</p>
            ) : (
              <ul className="space-y-1.5">
                {reminders.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[#FAFAFA]">{r.title}</div>
                      <div className="text-[11px] text-[#A1A1AA] tabular-nums">
                        {formatDateTime(r.due_at)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Done"
                        onClick={() => void handleReminderAction(r.id, "done")}
                        className="rounded p-1 text-emerald-400 hover:bg-[#27272A]"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Snooze 1d"
                        onClick={() => void handleReminderAction(r.id, "snooze")}
                        className="rounded p-1 text-[#A1A1AA] hover:bg-[#27272A]"
                      >
                        <Clock className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Dismiss"
                        onClick={() => void handleReminderAction(r.id, "dismiss")}
                        className="rounded p-1 text-[#A1A1AA] hover:bg-[#27272A] hover:text-red-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="jt-panel rounded-2xl p-5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.07em] text-[#A1A1AA]">
              Timeline
            </h2>
            <ol className="mt-3 space-y-3 border-l border-[#27272A] pl-4">
              {(app.events ?? []).map((ev) => (
                <li key={ev.id} className="relative text-sm">
                  <span
                    className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border border-[#09090B] ${
                      ev.type === "status" ? "bg-[#B7F34A]" : "bg-[#60A5FA]"
                    }`}
                  />
                  <div className="font-medium text-[#FAFAFA]">{ev.summary}</div>
                  {ev.note && <div className="text-xs text-[#A1A1AA]">{ev.note}</div>}
                  <div className="text-[11px] text-[#A1A1AA] tabular-nums">
                    {formatDateTime(ev.occurred_at)}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Permanently delete application?"
        description={`This removes ${app.company_name_snapshot} — ${app.title} and all its history, notes, and reminders.`}
        confirmLabel="Delete permanently"
        destructive
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
