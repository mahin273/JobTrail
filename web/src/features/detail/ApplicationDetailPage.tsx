import { ApplicationStatusSchema, type ApplicationStatus } from "@jobtrail/contracts";
import {
  Archive,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Hand,
  Pencil,
  Trash2,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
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
import { ConfirmDialog } from "../../components/ConfirmDialog.js";
import { PriorityDot } from "../../components/PriorityDot.js";
import { StatusBadge } from "../../components/StatusBadge.js";
import { useToast } from "../../components/Toast.js";
import { formatDateTime, formatShortDate } from "../../lib/dates.js";
import { isTypingTarget } from "../../lib/keyboard.js";
import { isSafeHttpUrl } from "../../lib/urls.js";

export function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const appQuery = useApplication(id);
  const changeStatus = useChangeApplicationStatus();
  const updateApp = useUpdateApplication(id ?? "");
  const archiveApp = useArchiveApplication();
  const deleteApp = useDeleteApplication();
  const touchApp = useTouchApplication(id ?? "");
  const addNote = useAddNote(id ?? "");
  const deleteNote = useDeleteNote(id ?? "");
  const replaceTags = useReplaceApplicationTags(id ?? "");

  const [jdOpen, setJdOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [noteInput, setNoteInput] = useState("");
  const [tagsInput, setTagsInput] = useState("");

  // Edit form fields
  const [editTitle, setEditTitle] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editPriority, setEditPriority] = useState(2);
  const [editDeadline, setEditDeadline] = useState("");
  const [editJd, setEditJd] = useState("");

  const app = appQuery.data;

  useEffect(() => {
    if (app) {
      setEditTitle(app.title);
      setEditLocation(app.location);
      setEditUrl(app.job_url);
      setEditPriority(app.priority);
      setEditDeadline(app.deadline_on ?? "");
      setEditJd(app.job_description);
      setTagsInput(app.tags.map((t) => t.name).join(", "));
    }
  }, [app]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "e") {
        e.preventDefault();
        setEditing((v) => !v);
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

  const handleDeleteConfirm = async () => {
    try {
      await deleteApp.mutateAsync(app.id);
      pushToast({ variant: "success", message: "Application permanently deleted" });
      navigate("/applications", { replace: true });
    } catch {
      pushToast({ variant: "error", message: "Failed to delete application" });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link
              to="/applications"
              className="inline-flex items-center gap-1 text-xs text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </Link>
            <h1 className="mt-1 text-xl font-semibold text-[#FAFAFA]">
              {app.company_name_snapshot} — {app.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs text-[#A1A1AA] tabular-nums">
              <StatusBadge status={app.status} compact />
              <PriorityDot priority={app.priority} />
              {app.work_mode && <span>{app.work_mode}</span>}
              {app.location && <span>{app.location}</span>}
              <span>Source: {app.source}</span>
              <span>Applied: {formatShortDate(app.applied_on)}</span>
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
      </div>

      {/* Two-column body */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left: Overview, JD snapshot, Notes */}
        <div className="space-y-4">
          <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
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

          <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4">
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

          <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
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

        {/* Right: Timeline */}
        <div className="space-y-4">
          <div className="rounded-xl border border-[#27272A] bg-[#111114] p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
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
