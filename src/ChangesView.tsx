import { useEffect, useState } from "react";
import { parseDiff, type DiffLine } from "./diff";
import type { ChangedFile } from "./TasksPanel";

type Props = {
  changed: ChangedFile[];
  fileDiff: (path: string) => Promise<string>;
  message: string;
  onMessage: (message: string) => void;
  busy: boolean;
  onSend: () => void;
  onClose: () => void;
};

const STATUS_COLOR: Record<ChangedFile["status"], string> = {
  added: "var(--green)",
  modified: "var(--gold)",
  deleted: "var(--star)",
  renamed: "var(--blue)",
};

const LINE_STYLE: Record<DiffLine["kind"], React.CSSProperties> = {
  add: { background: "rgba(40, 200, 64, 0.14)", color: "#c3f5cb" },
  del: { background: "rgba(247, 140, 108, 0.16)", color: "#ffd3c6" },
  hunk: { color: "var(--blue)", padding: "10px 0 4px" },
  same: { color: "var(--text-soft)" },
};

/** Look before you send: every changed file, green added lines, red removed lines. */
export function ChangesView({ changed, fileDiff, message, onMessage, busy, onSend, onClose }: Props) {
  const [selected, setSelected] = useState(changed[0]?.path ?? null);
  const [lines, setLines] = useState<DiffLine[] | null>(null);

  useEffect(() => {
    if (!selected) return;
    setLines(null);
    fileDiff(selected).then(
      (d) => setLines(parseDiff(d)),
      () => setLines([]),
    );
  }, [selected, fileDiff]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Review changes" style={{ position: "fixed", inset: 0, background: "rgba(5, 8, 18, 0.72)", display: "grid", placeItems: "center", zIndex: 50, padding: 24 }}>
      <div style={{ width: "min(1200px, 100%)", height: "min(820px, 100%)", background: "var(--bg)", border: "1px solid var(--border-strong)", borderRadius: 14, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <header style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", borderBottom: "1px solid var(--border)", background: "var(--panel)" }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Review changes</h2>
          <span style={{ color: "var(--text-muted)" }}>
            {changed.length} file{changed.length === 1 ? "" : "s"}
          </span>
          <button onClick={onClose} aria-label="Close review" style={{ marginLeft: "auto", height: 32, width: 32, borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" }}>
            ×
          </button>
        </header>

        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          <nav aria-label="Changed files" style={{ flex: "0 0 260px", borderRight: "1px solid var(--border)", background: "var(--panel)", overflowY: "auto", padding: 8 }}>
            {changed.length === 0 && <p style={{ color: "var(--text-muted)", padding: 8 }}>No changes since the last commit.</p>}
            {changed.map((f) => (
              <button key={f.path} onClick={() => setSelected(f.path)} aria-pressed={f.path === selected} style={{ width: "100%", display: "flex", gap: 8, alignItems: "baseline", textAlign: "left", border: "none", borderRadius: 6, padding: "7px 10px", background: f.path === selected ? "var(--selected)" : "transparent", color: "var(--text)" }}>
                <span style={{ color: STATUS_COLOR[f.status], fontSize: 11, fontWeight: 600, width: 62, flex: "0 0 62px" }}>{f.status}</span>
                <span style={{ wordBreak: "break-all" }}>{f.path}</span>
              </button>
            ))}
          </nav>

          <div role="region" aria-label="Changes in file" style={{ flex: 1, overflow: "auto", fontFamily: "var(--font-code)", fontSize: 12.5, lineHeight: "20px", padding: "6px 0" }}>
            {lines === null && selected && <p style={{ padding: 16, color: "var(--text-muted)" }}>Loading…</p>}
            {lines?.length === 0 && <p style={{ padding: 16, color: "var(--text-muted)" }}>No line changes to show (it may be a binary file).</p>}
            {lines?.map((l, i) => (
              <div key={i} style={{ display: "flex", ...LINE_STYLE[l.kind] }}>
                <span aria-hidden="true" style={{ flex: "0 0 48px", textAlign: "right", paddingRight: 10, color: "var(--text-muted)" }}>{l.newLine ?? l.oldLine ?? ""}</span>
                <span aria-hidden="true" style={{ flex: "0 0 16px" }}>{l.kind === "add" ? "+" : l.kind === "del" ? "−" : ""}</span>
                <span style={{ whiteSpace: "pre-wrap", paddingRight: 16 }}>
                  {l.kind === "add" && <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden" }}>Added: </span>}
                  {l.kind === "del" && <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden" }}>Removed: </span>}
                  {l.text}
                </span>
              </div>
            ))}
          </div>
        </div>

        <footer style={{ display: "flex", gap: 12, alignItems: "flex-end", padding: 14, borderTop: "1px solid var(--border)", background: "var(--panel)" }}>
          <label style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>
            What did you change?
            <input value={message} onChange={(e) => onMessage(e.target.value)} style={{ height: 40, borderRadius: 8, border: "1px solid var(--border-strong)", background: "var(--bg)", color: "var(--text)", padding: "0 10px", font: "inherit", fontWeight: 400 }} />
          </label>
          <button onClick={onSend} disabled={busy || !message.trim()} style={{ height: 40, padding: "0 18px", borderRadius: 8, border: "none", background: "var(--blue)", color: "var(--bg)", fontWeight: 600, opacity: busy || !message.trim() ? 0.55 : 1 }}>
            {busy ? "Sending…" : "Commit, push & open PR"}
          </button>
        </footer>
      </div>
    </div>
  );
}
