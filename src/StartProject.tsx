import { useEffect, useState } from "react";

/** The Rust and dialog steps behind New and Clone. Swappable in tests. */
export type StartSteps = {
  /** Asks where to put it. Null if you cancel. */
  pickFolder: () => Promise<string | null>;
  /** Makes a new Tauri project there and returns its path. */
  create: (parent: string, name: string) => Promise<string>;
  /** Copies a GitHub repo there and returns its path. */
  clone: (parent: string, repo: string) => Promise<string>;
};

type Kind = "new" | "clone";

const TEXT: Record<Kind, { label: string; placeholder: string; go: string; busy: string }> = {
  new: { label: "Name your app", placeholder: "my-app", go: "Create", busy: "Making your project and installing its packages… about a minute." },
  clone: { label: "GitHub repo", placeholder: "owner/repo or a github.com link", go: "Clone", busy: "Copying it from GitHub and installing its packages…" },
};

export const validName = (name: string) => /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(name);

/** One of the Welcome window's start buttons, which opens into a small form. */
export function StartProject({ kind, steps, onOpen, buttonStyle, children, openKey }: { kind: Kind; steps: StartSteps; onOpen: (path: string) => void; buttonStyle: React.CSSProperties; children: React.ReactNode; /** Opens the form (File → New or Clone). Changes every time. */ openKey?: number }) {
  const [open, setOpen] = useState(openKey !== undefined);
  useEffect(() => {
    if (openKey !== undefined) setOpen(true);
  }, [openKey]);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = TEXT[kind];

  if (!open) {
    return (
      <button style={buttonStyle} onClick={() => setOpen(true)}>
        {children}
      </button>
    );
  }

  const cleaned = kind === "new" ? value.trim().toLowerCase().replace(/\s+/g, "-") : value.trim();
  const ready = kind === "new" ? validName(cleaned) : cleaned.length > 2;

  async function go() {
    setError(null);
    const parent = await steps.pickFolder();
    if (!parent) return;
    setBusy(true);
    try {
      onOpen(kind === "new" ? await steps.create(parent, cleaned) : await steps.clone(parent, cleaned));
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
      setBusy(false);
    }
  }

  return (
    <div role="group" aria-label={kind === "new" ? "New Tauri project" : "Clone from GitHub"} style={{ display: "flex", flexDirection: "column", gap: 8, padding: 14, borderRadius: 10, background: "var(--raised)", border: "1px solid var(--border-strong)" }}>
      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600, fontSize: 13 }}>
        {t.label}
        <input
          autoFocus
          value={value}
          disabled={busy}
          placeholder={t.placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && ready && !busy && void go()}
          style={{ height: 36, borderRadius: 8, border: "1px solid var(--border-strong)", background: "var(--bg)", color: "var(--text)", padding: "0 10px", font: "inherit", fontWeight: 400 }}
        />
      </label>
      {kind === "new" && value && !ready && <span style={{ color: "var(--text-muted)", fontSize: 12 }}>Lowercase letters, numbers and dashes, like my-app.</span>}
      {busy ? (
        <span style={{ color: "var(--gold)", fontSize: 13 }}>{t.busy}</span>
      ) : (
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={go} disabled={!ready} style={{ flex: 1, height: 36, borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600, opacity: ready ? 1 : 0.55 }}>
            {t.go}…
          </button>
          <button onClick={() => (setOpen(false), setError(null))} style={{ height: 36, padding: "0 14px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" }}>
            Cancel
          </button>
        </div>
      )}
      {error && <span style={{ color: "var(--star)", fontSize: 12.5, whiteSpace: "pre-wrap" }}>{error}</span>}
    </div>
  );
}
