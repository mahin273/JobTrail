import { Loader2, RefreshCw } from "lucide-react";

export function WakingBanner({
  isWaking,
  serverUnavailable,
  onRetry,
}: {
  isWaking: boolean;
  serverUnavailable: boolean;
  onRetry: () => void;
}) {
  if (!isWaking && !serverUnavailable) return null;

  return (
    <div
      role="status"
      className={`border-b px-4 py-2.5 text-sm flex items-center justify-between gap-3 ${
        serverUnavailable
          ? "border-red-500/30 bg-red-950/40 text-red-200"
          : "border-amber-500/30 bg-amber-950/30 text-amber-200"
      }`}
    >
      <div className="flex items-center gap-2">
        {!serverUnavailable && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
        <span>
          {serverUnavailable
            ? "Could not reach the server. Free hosting may still be starting."
            : "Waking the server (free hosting, up to a minute)…"}
        </span>
      </div>
      {serverUnavailable && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-md border border-red-400/40 px-2.5 py-1 text-xs font-medium hover:bg-red-900/40"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}
