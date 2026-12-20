import type { ApplicationStatus } from "@jobtrail/contracts";
import { CalendarPlus, FileText, Mail, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { StatusBadge } from "../../components/StatusBadge.js";
import { Alert } from "../../components/ui/alert.js";
import { Button } from "../../components/ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog.js";
import { Textarea } from "../../components/ui/textarea.js";
import { analyzeRecruiterEmail } from "./emailParser.js";

export function PasteEmailDialog({
  open,
  onClose,
  currentStatus,
  onApplyStatus,
  onPrefillInterview,
  onSaveAsNote,
}: {
  open: boolean;
  onClose: () => void;
  currentStatus: ApplicationStatus;
  onApplyStatus: (status: ApplicationStatus) => Promise<void>;
  onPrefillInterview: (prefill: { dateTimeLocal?: string; locationOrLink?: string }) => void;
  onSaveAsNote: (noteBody: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const analysis = useMemo(() => analyzeRecruiterEmail(text), [text]);

  const handleClose = () => {
    setText("");
    onClose();
  };

  const handleApplyStatus = async () => {
    if (!analysis.suggestedStatus) return;
    setBusy(true);
    try {
      await onApplyStatus(analysis.suggestedStatus);
      handleClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNote = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await onSaveAsNote(`Email snippet:\n${text.trim()}`);
      handleClose();
    } finally {
      setBusy(false);
    }
  };

  const handlePrefillInterview = () => {
    onPrefillInterview({
      dateTimeLocal: analysis.suggestedDateTimeLocal ?? undefined,
      locationOrLink: analysis.meetingUrl ?? undefined,
    });
    handleClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && handleClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader className="border-b border-zinc-800 pb-3">
          <DialogTitle className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-zinc-200" />
            Paste email helper
          </DialogTitle>
          <DialogDescription>
            Deterministic parser (local, no AI). Suggests status updates, meeting links, and dates
            for your review.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 space-y-3">
          <Textarea
            rows={6}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste a recruiter email or message here…"
            aria-label="Email text"
          />

          {text.trim() && (
            <Alert variant="default" className="items-start justify-start">
              <Sparkles className="h-4 w-4 shrink-0 text-zinc-300" />
              <div className="space-y-1.5 text-xs">
                {analysis.evidence ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-zinc-300">
                      Matched <code className="text-zinc-100">"{analysis.evidence}"</code>
                    </span>
                    {analysis.suggestedStatus ? (
                      <>
                        <span className="text-zinc-500">→ Suggests</span>
                        <StatusBadge status={analysis.suggestedStatus} compact />
                      </>
                    ) : (
                      <span className="text-zinc-400">→ No status change (acknowledgment)</span>
                    )}
                  </div>
                ) : (
                  <p className="text-zinc-400">
                    No status keywords matched. You can still save the text as a note.
                  </p>
                )}

                {analysis.suggestedDateTimeLocal && (
                  <p className="text-zinc-300">
                    Detected time:{" "}
                    <code className="font-mono text-zinc-100">
                      {analysis.suggestedDateTimeLocal.replace("T", " ")}
                    </code>
                  </p>
                )}
                {analysis.meetingUrl && (
                  <p className="truncate text-zinc-300">
                    Detected meeting link:{" "}
                    <code className="text-zinc-100">{analysis.meetingUrl}</code>
                  </p>
                )}
              </div>
            </Alert>
          )}
        </div>

        <DialogFooter className="mt-4 flex-wrap justify-between gap-2">
          <Button variant="outline" onClick={handleClose} disabled={busy}>
            Close
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy || !text.trim()}
              onClick={() => void handleSaveNote()}
            >
              <FileText className="h-3.5 w-3.5" />
              Save as note
            </Button>
            {(analysis.suggestedDateTimeLocal ||
              analysis.meetingUrl ||
              analysis.suggestedStatus === "interviewing" ||
              analysis.suggestedStatus === "screening") && (
              <Button variant="outline" disabled={busy} onClick={handlePrefillInterview}>
                <CalendarPlus className="h-3.5 w-3.5" />
                Prefill interview
              </Button>
            )}
            {analysis.suggestedStatus && analysis.suggestedStatus !== currentStatus && (
              <Button disabled={busy} onClick={() => void handleApplyStatus()}>
                Apply {analysis.suggestedStatus}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
