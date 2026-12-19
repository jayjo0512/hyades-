import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { StarLogo } from "./StarLogo";
import { FileTree } from "./FileTree";
import type { Project } from "./recentProjects";
import type { ProjectApi } from "./projectApi";
import type { Autocomplete, AutocompleteStatus } from "./autocomplete";

export type EditorProps = {
  path: string;
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
};

type OpenFile = { path: string; text: string; saved: string };

type Props = {
  project: Project;
  api: ProjectApi;
  Editor: ComponentType<EditorProps>;
  autocomplete: Autocomplete;
  /** The Tasks panel on the right. Gets a way to write to Build output. */
  tasks?: (log: (text: string) => void) => ReactNode;
  onClose: () => void;
};

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** The main window: files on the left, the editor in the middle, output below. */
export function Workshop({ project, api, Editor, autocomplete, tasks, onClose }: Props) {
  const [files, setFiles] = useState<OpenFile[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [message, setMessage] = useState("Ready.");
  const [status, setStatus] = useState<AutocompleteStatus>("starting");

  useEffect(() => {
    autocomplete.start(project.path).then(setStatus, () => setStatus("failed"));
  }, [autocomplete, project.path]);

  async function installRustAnalyzer() {
    setStatus("installing");
    try {
      await autocomplete.install();
      setStatus(await autocomplete.start(project.path));
    } catch (e) {
      setStatus("failed");
      setMessage(`Couldn't install rust-analyzer: ${e}`);
    }
  }

  const openFile = useCallback(
    async (path: string) => {
      setActive(path);
      if (files.some((f) => f.path === path)) return;
      try {
        const text = await api.readFile(path);
        setFiles((fs) => [...fs, { path, text, saved: text }]);
      } catch (e) {
        setMessage(String(e));
      }
    },
    [api, files],
  );

  const current = files.find((f) => f.path === active) ?? null;

  function edit(text: string) {
    setFiles((fs) => fs.map((f) => (f.path === active ? { ...f, text } : f)));
  }

  async function save() {
    if (!current) return;
    try {
      await api.writeFile(current.path, current.text);
      setFiles((fs) => fs.map((f) => (f.path === current.path ? { ...f, saved: current.text } : f)));
      setMessage(`Saved ${fileName(current.path)}`);
    } catch (e) {
      setMessage(String(e));
    }
  }

  function closeFile(path: string) {
    const rest = files.filter((f) => f.path !== path);
    setFiles(rest);
    if (active === path) setActive(rest[rest.length - 1]?.path ?? null);
  }

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 16px", background: "var(--panel)", borderBottom: "1px solid var(--border)", minHeight: 56 }}>
        <StarLogo size={26} />
        <strong style={{ fontSize: 15 }}>Hyades</strong>
        <span style={{ padding: "8px 12px", borderRadius: 8, background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text-soft)" }}>{project.name}</span>
        <button disabled title="Coming next" style={{ height: 36, padding: "0 14px", borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600, opacity: 0.55 }}>
          ▶ Run
        </button>
        <span style={{ color: "var(--text-muted)", fontSize: 12 }}>Build and Run come next</span>
        <button onClick={onClose} style={{ marginLeft: "auto", height: 36, padding: "0 14px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" }}>
          Close project
        </button>
      </header>

      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        <aside style={{ flex: "0 0 240px", background: "var(--panel)", borderRight: "1px solid var(--border)", minHeight: 0 }}>
          <FileTree root={project.path} listDir={api.listDir} selectedPath={active} onOpenFile={openFile} />
        </aside>

        <main style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <div role="tablist" aria-label="Open files" style={{ display: "flex", background: "var(--panel)", borderBottom: "1px solid var(--border)", overflowX: "auto" }}>
            {files.map((f) => (
              <div key={f.path} style={{ display: "flex", alignItems: "center", borderTop: `2px solid ${f.path === active ? "var(--gold)" : "transparent"}`, background: f.path === active ? "var(--bg)" : "transparent" }}>
                <button role="tab" aria-selected={f.path === active} onClick={() => setActive(f.path)} style={{ border: "none", background: "transparent", padding: "10px 4px 10px 16px", color: f.path === active ? "var(--text)" : "var(--text-muted)" }}>
                  {fileName(f.path)}
                  {f.text !== f.saved && <span aria-label="unsaved changes"> ●</span>}
                </button>
                <button aria-label={`Close ${fileName(f.path)}`} onClick={() => closeFile(f.path)} style={{ border: "none", background: "transparent", color: "var(--text-muted)", padding: "10px 12px 10px 6px" }}>
                  ×
                </button>
              </div>
            ))}
          </div>

          <div style={{ flex: 1, minHeight: 0 }}>
            {current ? (
              <Editor path={current.path} value={current.text} onChange={edit} onSave={save} />
            ) : (
              <p style={{ margin: 0, height: "100%", display: "grid", placeItems: "center", color: "var(--text-muted)" }}>Pick a file on the left to start.</p>
            )}
          </div>

          <section aria-label="Build output" style={{ height: 180, borderTop: "1px solid var(--border)", background: "var(--panel)", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--border)", fontSize: 12, fontWeight: 500 }}>Build output</div>
            <pre role="log" style={{ margin: 0, padding: "10px 16px", fontFamily: "var(--font-code)", fontSize: 12, color: "var(--text-soft)", overflow: "auto" }}>{message}</pre>
          </section>
        </main>
        {tasks?.(setMessage)}
      </div>

      <footer style={{ display: "flex", gap: 18, alignItems: "center", padding: "0 14px", height: 28, background: "var(--panel)", borderTop: "1px solid var(--border)", color: "var(--text-muted)", fontSize: 11.5 }}>
        <span role="status">
          {status === "starting" && "Starting autocomplete…"}
          {status === "ready" && <><span style={{ color: "var(--green)" }}>●</span> Autocomplete ready (rust-analyzer)</>}
          {status === "installing" && "Installing rust-analyzer… this takes a minute"}
          {status === "failed" && <><span style={{ color: "var(--star)" }}>●</span> Autocomplete didn't start</>}
          {status === "restart" && "Restart Hyades to turn on autocomplete for this project"}
          {status === "missing" && (
            <>
              <span style={{ color: "var(--star)" }}>●</span> Autocomplete needs rust-analyzer{" "}
              <button onClick={installRustAnalyzer} style={{ marginLeft: 6, height: 22, padding: "0 10px", borderRadius: 6, border: "none", background: "var(--gold)", color: "var(--bg)", fontSize: 11.5, fontWeight: 600 }}>
                Install
              </button>
            </>
          )}
        </span>
        <span style={{ marginLeft: "auto" }}>{project.path}</span>
      </footer>
    </div>
  );
}
