import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled application error:", error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center px-4">
          <div className="glass w-full max-w-md rounded-[28px] p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger/10">
              <AlertCircle className="h-6 w-6 text-danger" />
            </div>
            <h1 className="mt-5 text-[22px] font-semibold tracking-[-0.02em] text-ink">Something went wrong</h1>
            <p className="mt-2 text-[15px] text-ink-secondary">
              The page hit an unexpected error. Reloading usually fixes it.
            </p>
            <div className="mt-6 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-10 rounded-full bg-navy px-5 text-sm font-medium text-white transition-colors hover:bg-navy-hover"
              >
                Reload
              </button>
              <a
                href="/"
                className="flex h-10 items-center rounded-full bg-white/70 px-5 text-sm font-medium text-ink ring-1 ring-hairline transition-colors hover:bg-white/90"
              >
                Go to problems
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
