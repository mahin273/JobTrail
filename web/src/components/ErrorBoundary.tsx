import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./ui/button.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card.js";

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
      <div className="min-h-screen bg-black text-zinc-100 flex items-center justify-center p-6">
        <Card className="max-w-md w-full">
          <CardHeader>
            <CardTitle className="text-base">Something went wrong</CardTitle>
            <CardDescription>
              An unexpected UI error occurred. Reload the page or copy diagnostics.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button onClick={() => window.location.reload()}>Reload</Button>
            <Button
              variant="outline"
              onClick={() => void navigator.clipboard?.writeText(diagnostic)}
            >
              Copy diagnostic
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }
}
