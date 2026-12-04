import { Component, type ErrorInfo, type ReactNode } from "react";

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Intentionally minimal; diagnostic copy avoids leaking sensitive state
  }

  override render() {
    if (!this.state.hasError) return this.props.children;
    const diagnostic = JSON.stringify(
      {
        route: typeof window !== "undefined" ? window.location.pathname : "",
        error: this.state.message,
        time: new Date().toISOString(),
      },
      null,
      2,
    );

    return (
      <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-[#27272A] bg-[#111114] p-6">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="mt-2 text-sm text-[#A1A1AA]">
            An unexpected UI error occurred. Reload the page or copy diagnostics.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#B7F34A] px-3 py-1.5 text-sm font-medium text-[#09090B]"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(diagnostic)}
              className="rounded-lg border border-[#27272A] px-3 py-1.5 text-sm text-[#FAFAFA]"
            >
              Copy diagnostic
            </button>
          </div>
        </div>
      </div>
    );
  }
}
