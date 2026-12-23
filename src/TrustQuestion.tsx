import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Project } from "./recentProjects";

/** Remembers which projects you trust. Swappable in tests. */
export type TrustSteps = {
  check: (root: string) => Promise<boolean>;
  /** Saves the yes, then installs the project's packages if they're missing. */
  trust: (root: string) => Promise<void>;
};

export const trustSteps: TrustSteps = {
  check: (root) => invoke<boolean>("project_trusted", { root }),
  trust: async (root) => {
    await invoke("trust_project", { root });
    await invoke("install_missing_packages", { root });
  },
};

const button = { height: 44, padding: "0 18px", borderRadius: 8, fontWeight: 600 } as const;

type Props = { project: Project; onTrust: () => Promise<void>; onLook: () => void; onCancel: () => void };

/** Asked the first time you open a project, before anything in it can run. */
export function TrustQuestion({ project, onTrust, onLook, onCancel }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function yes() {
    setBusy(true);
    setError(null);
    try {
      await onTrust();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-label="Do you trust this project?" style={{ height: "100%", display: "grid", placeItems: "center", padding: 32 }}>
      <div style={{ maxWidth: 520, width: "100%", display: "flex", flexDirection: "column", gap: 14, padding: 28, borderRadius: 14, background: "var(--raised)", border: "1px solid var(--border-strong)", lineHeight: 1.55 }}>
        <h1 style={{ margin: 0, fontSize: 21, fontWeight: 600 }}>Do you trust {project.name}?</h1>
        <p style={{ margin: 0, color: "var(--text-soft)", fontSize: 14 }}>
          Run, Build and autocomplete all run code that's in the project. If you made it, or you know who did, say yes. If you're not sure, look around first. Nothing in it will run.
        </p>
        <span style={{ color: "var(--text-muted)", fontSize: 12, overflowWrap: "anywhere" }}>{project.path}</span>
        {busy ? (
          <span role="status" style={{ color: "var(--gold)" }}>Getting it ready… the first time can take a minute.</span>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button onClick={yes} style={{ ...button, border: "none", background: "var(--gold)", color: "var(--bg)" }}>Yes, I trust it</button>
            <button onClick={onLook} style={{ ...button, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" }}>Just look around</button>
            <button onClick={onCancel} style={{ ...button, border: "none", background: "transparent", color: "var(--text-muted)" }}>Cancel</button>
          </div>
        )}
        {error && <span role="alert" style={{ color: "var(--star)", fontSize: 12.5, whiteSpace: "pre-wrap" }}>{error}</span>}
      </div>
    </div>
  );
}
