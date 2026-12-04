export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#141418]/95 p-5 backdrop-blur-xl shadow-[0_24px_60px_-12px_rgba(0,0,0,0.9)]">
        <h2 id="confirm-dialog-title" className="text-base font-semibold tracking-tight text-[#FAFAFA]">
          {title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="jt-btn-secondary rounded-lg px-3.5 py-1.5 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
              destructive
                ? "bg-red-500 text-white shadow-[0_0_20px_-5px_rgba(239,68,68,0.6)] hover:bg-red-600"
                : "jt-btn-primary"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
