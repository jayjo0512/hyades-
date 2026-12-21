import { useEffect, useState } from "react";
import { StarLogo } from "./StarLogo";
import type { Project } from "./recentProjects";
import { SetupTools, type ToolName } from "./SetupTools";
import { StartProject, type StartSteps } from "./StartProject";

export type ToolCheck = { rust: boolean; node: boolean; rust_analyzer?: boolean; xcode?: boolean };

type Props = {
  recents: Project[];
  onOpenFolder: () => void;
  onOpenRecent: (project: Project) => void;
  checkTools: () => Promise<ToolCheck>;
  /** Installs a missing tool. Without it, missing tools are only named. */
  installTool?: (tool: ToolName) => Promise<void>;
  onOpenSettings?: () => void;
  /** New project and Clone. Without them those buttons say coming soon. */
  start?: StartSteps;
  onOpenPath?: (path: string) => void;
  /** File → New Tauri Project or Clone from GitHub opens that form. */
  startWith?: { kind: "new" | "clone"; key: number } | null;
  /** File → Set Up My Mac: look again. Changes every time. */
  recheckKey?: number;
};

/** What you see when Hyades opens: start something, or pick up where you left off. */
export function Welcome({ recents, onOpenFolder, onOpenRecent, checkTools, installTool, onOpenSettings, start, onOpenPath, startWith, recheckKey }: Props) {
  const [tools, setTools] = useState<ToolCheck | null>(null);
  // Set Up My Mac was picked from the menu, so say what we found even when nothing is missing.
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    if (recheckKey) {
      setTools(null);
      setAsked(true);
    }
    checkTools().then(setTools, () => setTools({ rust: false, node: false }));
  }, [checkTools, recheckKey]);

  const missing = tools ? [tools.xcode === false && "Apple's developer tools", !tools.rust && "Rust", !tools.node && "Node"].filter(Boolean) : [];

  return (
    <div style={{ height: "100%", display: "flex" }}>
      <section style={{ flex: 1, padding: "48px 44px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 28, maxWidth: 560, margin: "0 auto" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}>
          <StarLogo />
          <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Hyades</h1>
          <p style={{ margin: 0, color: "var(--text-soft)", fontSize: 14 }}>A free workshop for building Tauri apps</p>
        </div>
        {tools && missing.length > 0 && installTool && (
          <div aria-label="Your Mac needs a few things" style={setupCard}>
            <strong style={{ fontSize: 15 }}>Your Mac needs a few free tools first</strong>
            <span style={{ color: "var(--text-soft)" }}>Tauri apps are built with Rust and Node. Hyades downloads and installs them for you. No Terminal, no hunting.</span>
            <SetupTools tools={tools} checkTools={checkTools} installTool={installTool} onDone={setTools} />
          </div>
        )}
        {asked && tools === null && (
          <div aria-label="Checking your Mac" style={setupCard}>
            <span style={{ color: "var(--text-soft)" }}>Checking this Mac for Rust, Node and Apple's tools…</span>
          </div>
        )}
        {asked && tools && missing.length === 0 && (
          <div aria-label="Your Mac is all set" style={setupCard}>
            <strong style={{ fontSize: 15 }}><span style={{ color: "var(--green)" }}>✓</span> This Mac is all set</strong>
            <span style={{ color: "var(--text-soft)" }}>Rust, Node and Apple's developer tools are installed. Nothing to do.</span>
            <button onClick={() => setAsked(false)} style={{ alignSelf: "flex-start", height: 32, padding: "0 14px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" }}>
              OK
            </button>
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {start && onOpenPath ? (
            <StartProject kind="new" steps={start} onOpen={onOpenPath} buttonStyle={primary} openKey={startWith?.kind === "new" ? startWith.key : undefined}>＋ New Tauri project</StartProject>
          ) : (
            <button style={primary} disabled title="Coming soon">
              ＋ New Tauri project <span style={{ fontWeight: 400, opacity: 0.7 }}>· coming soon</span>
            </button>
          )}
          <button style={secondary} onClick={onOpenFolder}>Open a folder</button>
          {start && onOpenPath ? (
            <StartProject kind="clone" steps={start} onOpen={onOpenPath} buttonStyle={secondary} openKey={startWith?.kind === "clone" ? startWith.key : undefined}>Clone from GitHub</StartProject>
          ) : (
            <button style={secondary} disabled title="Coming soon">
              Clone from GitHub <span style={{ color: "var(--text-muted)" }}>· coming soon</span>
            </button>
          )}
        </div>
        {onOpenSettings && (
          <button onClick={onOpenSettings} style={{ alignSelf: "center", border: "none", background: "transparent", color: "var(--text-muted)", textDecoration: "underline" }}>
            Settings
          </button>
        )}
      </section>

      <aside aria-label="Recent projects" style={{ flex: "0 0 340px", background: "var(--panel)", borderLeft: "1px solid var(--border)", padding: "28px 20px", display: "flex", flexDirection: "column", gap: 6 }}>
        <h2 style={{ margin: 0, padding: "0 10px 8px", color: "var(--text-muted)", fontSize: 11, fontWeight: 600, letterSpacing: "0.06em" }}>RECENT PROJECTS</h2>
        {recents.length === 0 && <p style={{ margin: 0, padding: "0 10px", color: "var(--text-muted)" }}>Nothing yet. Open a folder to start.</p>}
        {recents.map((p) => (
          <button key={p.path} onClick={() => onOpenRecent(p)} style={recentRow}>
            <span style={{ fontWeight: 600, color: "var(--text)" }}>{p.name}</span>
            <span style={{ color: "var(--text-muted)", fontSize: 12 }}>{p.path}</span>
          </button>
        ))}
        <div role="status" style={{ marginTop: "auto", padding: "12px 10px 0", borderTop: "1px solid var(--border)", color: "var(--text-soft)", fontSize: 12 }}>
          {tools === null && "Checking for Rust and Node…"}
          {tools && missing.length === 0 && <><span style={{ color: "var(--green)" }}>●</span> Rust and Node found</>}
          {tools && missing.length > 0 && !installTool && <><span style={{ color: "var(--star)" }}>●</span> Not found: {missing.join(" and ")}</>}
          {tools && missing.length > 0 && installTool && <><span style={{ color: "var(--star)" }}>●</span> Setting up: {missing.join(", ")}</>}
        </div>
      </aside>
    </div>
  );
}

const base: React.CSSProperties = { height: 48, borderRadius: 10, fontSize: 14, textAlign: "left", padding: "0 18px" };
const primary: React.CSSProperties = { ...base, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600 };
const secondary: React.CSSProperties = { ...base, border: "1px solid var(--border-strong)", background: "var(--raised)", color: "var(--text)" };
const setupCard: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 8, padding: 18, borderRadius: 12, border: "1px solid var(--gold)", background: "var(--raised)" };
const recentRow: React.CSSProperties = { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, padding: 10, borderRadius: 8, border: "none", background: "transparent", textAlign: "left" };
