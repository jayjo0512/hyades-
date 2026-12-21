import { Component, type ReactNode } from "react";

/**
 * If a screen breaks, show what went wrong instead of a blank window,
 * with a way back to the start.
 */
export class CrashScreen extends Component<{ children: ReactNode; onRestart?: () => void }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const details = `${error.message}\n\n${error.stack ?? ""}`.trim();
    const restart = this.props.onRestart ?? (() => window.location.reload());
    return (
      <div role="alert" style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: 32 }}>
        <div style={{ maxWidth: 640, width: "100%", display: "flex", flexDirection: "column", gap: 12, padding: 24, borderRadius: 12, border: "1px solid var(--star)", background: "var(--raised)" }}>
          <strong style={{ fontSize: 17 }}>Hyades hit a snag</strong>
          <span style={{ color: "var(--text-soft)" }}>This screen broke. Your files are fine. Take a screenshot of this box so it can be fixed, then start over.</span>
          <pre style={{ margin: 0, maxHeight: 220, overflow: "auto", padding: 12, borderRadius: 8, background: "var(--bg)", color: "var(--text-soft)", fontSize: 12, whiteSpace: "pre-wrap" }}>{details}</pre>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={restart} style={{ height: 36, padding: "0 16px", borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600 }}>
              Back to start
            </button>
            <button onClick={() => void navigator.clipboard?.writeText(details)} style={{ height: 36, padding: "0 16px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" }}>
              Copy details
            </button>
          </div>
        </div>
      </div>
    );
  }
}
