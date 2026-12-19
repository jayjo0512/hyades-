import { useEffect, useState } from "react";

export type ClaudeStatus = "no_claude" | "not_connected" | "connected" | "needs_fix";

export type ClaudeSteps = {
  status: () => Promise<ClaudeStatus>;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
};

const SAYS: Record<ClaudeStatus, string> = {
  connected: "Connected. Claude can open files, save them, press Run or Build and read the output, right here in Hyades.",
  not_connected: "Let Claude work in Hyades with you: open files, save them, press Run or Build and read the output.",
  needs_fix: "Claude is pointed at a different copy of Hyades (it may have moved). Press Fix to point it here.",
  no_claude: "Claude's desktop app isn't on this Mac yet. Get it at claude.ai/download, then come back and press Connect.",
};

/** Settings → Claude: one button hooks Hyades' MCP connector into Claude's app. */
export function ConnectClaude({ steps }: { steps: ClaudeSteps }) {
  const [status, setStatus] = useState<ClaudeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    steps.status().then(setStatus, (e) => setNote(String(e)));
  }, [steps]);

  async function act(kind: "connect" | "disconnect") {
    setBusy(true);
    setNote(null);
    try {
      await steps[kind]();
      setStatus(await steps.status());
      setNote(kind === "connect" ? "Done. Quit Claude and open it again, and Hyades shows up in its connectors." : "Disconnected. Quit and reopen Claude to finish.");
    } catch (e) {
      setNote(String(e));
    }
    setBusy(false);
  }

  return (
    <section aria-label="Claude" style={{ display: "flex", flexDirection: "column", gap: 8, padding: 14, borderRadius: 10, background: "var(--raised)" }}>
      <span style={{ fontWeight: 600 }}>
        Claude{" "}
        {status === "connected" && <span style={{ marginLeft: 6, fontWeight: 400, color: "var(--green)" }}>● connected</span>}
      </span>
      <span style={{ color: "var(--text-muted)" }}>{status ? SAYS[status] : "Checking…"}</span>
      <div style={{ display: "flex", gap: 8 }}>
        {(status === "not_connected" || status === "no_claude") && (
          <button onClick={() => act("connect")} disabled={busy} style={gold}>Connect to Claude</button>
        )}
        {status === "needs_fix" && <button onClick={() => act("connect")} disabled={busy} style={gold}>Fix</button>}
        {status === "connected" && <button onClick={() => act("disconnect")} disabled={busy} style={plain}>Disconnect</button>}
      </div>
      {note && <span role="status" style={{ color: "var(--gold)" }}>{note}</span>}
    </section>
  );
}

const gold: React.CSSProperties = { height: 34, padding: "0 14px", borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600 };
const plain: React.CSSProperties = { height: 34, padding: "0 14px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" };
