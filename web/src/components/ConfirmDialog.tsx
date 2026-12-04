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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#27272A] bg-[#18181B] p-5 shadow-xl">
        <h2 id="confirm-dialog-title" className="text-base font-semibold text-[#FAFAFA]">
          {title}
        </h2>
        <p className="mt-2 text-sm text-[#A1A1AA]">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#27272A] px-3 py-1.5 text-sm text-[#FAFAFA] hover:bg-[#27272A]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              destructive
                ? "bg-red-500 text-white hover:bg-red-600"
                : "bg-[#B7F34A] text-[#09090B] hover:brightness-95"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
