import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { StarLogo } from "./StarLogo";
import { FileTree } from "./FileTree";
import type { Project } from "./recentProjects";
import type { ProjectApi } from "./projectApi";
import type { Autocomplete, AutocompleteStatus } from "./autocomplete";
import type { OutputLine, Runner } from "./runner";
import type { Remote } from "./remote";
import { candidatePaths, findLocation } from "./errorLinks";
import { SetupTools, type ToolName } from "./SetupTools";
import type { ToolCheck } from "./Welcome";
import { textBoxHistory, typingInTextBox, type MenuCommand } from "./menu";

export type EditorProps = {
  path: string;
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  /** Jump here (e.g. from a clicked error). `key` changes on every jump. */
  goTo?: { line: number; column: number; key: number };
  /** An Edit menu item for the editor to do. `key` changes every time. */
  command?: EditorCommand;
};

export type EditorCommand = { name: "find" | "replace" | "goToLine" | "comment" | "undo" | "redo"; key: number };

type OpenFile = { path: string; text: string; saved: string };

type RunState = "idle" | "running" | "building" | "finished" | "failed" | "stopped";

const RUN_LABEL: Record<RunState, [string, string]> = {
  idle: ["Not running", "var(--text-muted)"],
  running: ["Running", "var(--green)"],
  building: ["Building a release…", "var(--gold)"],
  finished: ["Finished", "var(--green)"],
  failed: ["Stopped with errors", "var(--star)"],
  stopped: ["Stopped", "var(--text-muted)"],
};

type Props = {
  project: Project;
  api: ProjectApi;
  Editor: ComponentType<EditorProps>;
  autocomplete: Autocomplete;
  runner: Runner;
  /** Things Claude does through the MCP connector. */
  remote?: Remote;
  /** The Tasks panel on the right. Gets a way to write to Build output. */
  tasks?: (log: (text: string) => void) => ReactNode;
  onOpenSettings?: () => void;
  onClose: () => void;
  /** "Tauri 2.x is out" check for the open project. Left out in tests. */
  tauriCheck?: () => Promise<{ text: string; url: string } | null>;
  /** Opens a web page (the upgrade notes). */
  openUrl?: (url: string) => void;
  /** Checks for Rust, Node and Apple's tools, and installs what's missing. */
  tools?: { check: () => Promise<ToolCheck>; install: (tool: ToolName) => Promise<void> };
  /** Set when you're just looking around: nothing in the project may run. Asks the trust question again. */
  onAskTrust?: () => void;
  /** The latest click in the Mac menu bar. */
  menu?: MenuCommand | null;
};

const toolsMissing = (t: ToolCheck) => !t.rust || !t.node || t.xcode === false;

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** The main window: files on the left, the editor in the middle, output below. */
export function Workshop({ project, api, Editor, autocomplete, runner, remote, tasks, onOpenSettings, onClose, tauriCheck, openUrl, tools, menu, onAskTrust }: Props) {
  const lookOnly = !!onAskTrust;
  const [show, setShow] = useState({ files: true, tasks: true, output: true });
  const [editorCommand, setEditorCommand] = useState<EditorCommand | undefined>(undefined);
  const [toolCheck, setToolCheck] = useState<ToolCheck | null>(null);
  const recheckTools = useCallback(() => {
    tools?.check().then(setToolCheck, () => {});
  }, [tools]);
  useEffect(recheckTools, [recheckTools]);
  const [tauriNote, setTauriNote] = useState<{ text: string; url: string } | null>(null);
  useEffect(() => {
    setTauriNote(null);
    tauriCheck?.().then(setTauriNote, () => {});
  }, [tauriCheck]);
  const [files, setFiles] = useState<OpenFile[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [output, setOutput] = useState<OutputLine[]>([{ line: lookOnly ? "Run and Build are off while you're just looking." : "Ready. Press ▶ Run to build and launch your app.", error: false }]);
  const [run, setRun] = useState<RunState>("idle");
  const [jump, setJump] = useState<{ path: string; line: number; column: number; key: number } | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  // Build output keeps the newest 500 lines.
  const addLine = useCallback((l: OutputLine) => setOutput((o) => [...o, l].slice(-500)), []);
  const setMessage = useCallback((line: string) => addLine({ line, error: false }), [addLine]);

  useEffect(() => {
    const offOut = runner.onOutput(addLine);
    const offExit = runner.onExit((code) => {
      setRun(code === 0 ? "finished" : code === null ? "stopped" : "failed");
      if (code !== 0 && code !== null) recheckTools();
      addLine({ line: code === 0 ? "✓ Done." : code === null ? "■ Stopped." : `✗ Ended with code ${code}.`, error: code !== 0 && code !== null });
    });
    return () => {
      offOut();
      offExit();
      void runner.stop(); // leaving the project stops its app
    };
  }, [runner, addLine, recheckTools]);

  useEffect(() => {
    logRef.current?.scrollTo?.({ top: logRef.current.scrollHeight });
  }, [output]);

  async function start(kind: "running" | "building") {
    setOutput([]);
    setRun(kind);
    try {
      await (kind === "running" ? runner.run() : runner.build());
    } catch (e) {
      setRun("failed");
      addLine({ line: String(e), error: true });
      recheckTools();
    }
  }
  const [status, setStatus] = useState<AutocompleteStatus>("starting");

  useEffect(() => {
    if (lookOnly) return;
    autocomplete.start(project.path).then(setStatus, () => setStatus("failed"));
  }, [autocomplete, project.path, lookOnly]);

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

  // Claude opened a file, saved one, or pressed Run/Build through MCP.
  useEffect(() => {
    if (!remote) return;
    const offs = [
      remote.onOpenFile((path) => void openFile(path)),
      remote.onFileUpdated(async (path) => {
        const text = await api.readFile(path).catch(() => null);
        if (text === null) return;
        // Only refresh files without unsaved edits, so nobody's typing is lost.
        setFiles((fs) => fs.map((f) => (f.path === path && f.text === f.saved ? { ...f, text, saved: text } : f)));
        setMessage(`Claude saved ${fileName(path)}`);
      }),
      remote.onRunStarted((task) => {
        setOutput([]);
        setRun(task === "dev" ? "running" : "building");
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [remote, api, openFile, setMessage]);

  /** Click an error in Build output → open that file at that line. */
  async function openError(text: string) {
    const loc = findLocation(text);
    if (!loc) return;
    for (const path of candidatePaths(project.path, loc.path)) {
      const ok = await api.readFile(path).then(() => true, () => false);
      if (ok) {
        await openFile(path);
        setJump({ path, line: loc.line, column: loc.column, key: Date.now() });
        return;
      }
    }
    setMessage(`Couldn't find ${loc.path} in this project`);
  }

  const current = files.find((f) => f.path === active) ?? null;
  const busy = run === "running" || run === "building";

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

  async function saveAll() {
    const unsaved = files.filter((f) => f.text !== f.saved);
    for (const f of unsaved) {
      try {
        await api.writeFile(f.path, f.text);
        setFiles((fs) => fs.map((x) => (x.path === f.path ? { ...x, saved: f.text } : x)));
      } catch (e) {
        setMessage(String(e));
      }
    }
    setMessage(unsaved.length ? `Saved ${unsaved.length} file${unsaved.length === 1 ? "" : "s"}` : "Nothing to save");
  }

  // Clicks in the Mac menu bar.
  const menuRef = useRef<(id: string) => void>(() => {});
  menuRef.current = (id: string) => {
    const edit = (name: EditorCommand["name"]) => current && setEditorCommand({ name, key: Date.now() });
    switch (id) {
      case "save": return void save();
      case "save_all": return void saveAll();
      case "close_file": return active ? closeFile(active) : onClose();
      case "undo":
      case "redo":
        return typingInTextBox() || !current ? textBoxHistory(id) : edit(id);
      case "find": return edit("find");
      case "replace": return edit("replace");
      case "go_to_line": return edit("goToLine");
      case "comment": return edit("comment");
      case "toggle_files": return setShow((s) => ({ ...s, files: !s.files }));
      case "toggle_tasks": return setShow((s) => ({ ...s, tasks: !s.tasks }));
      case "toggle_output": return setShow((s) => ({ ...s, output: !s.output }));
      case "run":
      case "build":
        if (busy || lookOnly) return;
        setShow((s) => ({ ...s, output: true }));
        return void start(id === "run" ? "running" : "building");
      case "stop": return busy ? void runner.stop() : undefined;
      case "set_up_mac":
        return tools?.check().then((t) => {
          setToolCheck(t);
          if (!toolsMissing(t)) setMessage("✓ Rust, Node and Apple's tools are all set on this Mac.");
        }, () => {});
    }
  };
  useEffect(() => {
    if (menu) menuRef.current(menu.id);
  }, [menu?.key]);

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 16px", background: "var(--panel)", borderBottom: "1px solid var(--border)", minHeight: 56 }}>
        <StarLogo size={26} />
        <strong style={{ fontSize: 15 }}>Hyades</strong>
        <span style={{ padding: "8px 12px", borderRadius: 8, background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text-soft)" }}>{project.name}</span>
        <button onClick={() => start("running")} disabled={busy || lookOnly} aria-label="Run" style={{ height: 36, padding: "0 14px", borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600, opacity: busy || lookOnly ? 0.55 : 1 }}>
          ▶ Run
        </button>
        <button onClick={() => runner.stop()} disabled={!busy} aria-label="Stop" style={{ height: 36, padding: "0 12px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)", opacity: busy ? 1 : 0.55 }}>
          ■
        </button>
        <button onClick={() => start("building")} disabled={busy || lookOnly} style={{ height: 36, padding: "0 14px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)", opacity: busy || lookOnly ? 0.55 : 1 }}>
          Build
        </button>
        <span role="status" style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", borderRadius: 8, background: "var(--raised)" }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: RUN_LABEL[run][1] }} />
          {run === "running" ? `Running ${project.name}` : RUN_LABEL[run][0]}
        </span>
        {onOpenSettings && (
          <button onClick={onOpenSettings} style={{ marginLeft: "auto", height: 36, padding: "0 14px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" }}>
            Settings
          </button>
        )}
        <button onClick={onClose} style={{ marginLeft: onOpenSettings ? 0 : "auto", height: 36, padding: "0 14px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" }}>
          Close project
        </button>
      </header>

      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        {show.files && <aside style={{ flex: "0 0 240px", background: "var(--panel)", borderRight: "1px solid var(--border)", minHeight: 0 }}>
          <FileTree root={project.path} listDir={api.listDir} selectedPath={active} onOpenFile={openFile} />
        </aside>}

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

          {onAskTrust && (
            <div role="note" aria-label="Just looking" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", background: "var(--raised)", borderBottom: "1px solid var(--gold)", fontSize: 12.5 }}>
              <span style={{ color: "var(--text-soft)" }}>You're just looking around. Nothing in this project will run.</span>
              <button onClick={onAskTrust} style={{ border: "none", background: "transparent", color: "var(--blue)", padding: 0, fontSize: 12.5, textDecoration: "underline" }}>
                I trust it
              </button>
            </div>
          )}

          {!lookOnly && tools && toolCheck && toolsMissing(toolCheck) && (
            <div role="note" aria-label="Set up my Mac" style={{ display: "flex", flexDirection: "column", gap: 6, padding: "12px 16px", background: "var(--raised)", borderBottom: "1px solid var(--gold)", fontSize: 12.5 }}>
              <strong>Run and Build need a few free tools on this Mac.</strong>
              <SetupTools tools={toolCheck} checkTools={tools.check} installTool={tools.install} onDone={setToolCheck} />
            </div>
          )}

          {tauriNote && (
            <div role="note" aria-label="Tauri update" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", background: "var(--raised)", borderBottom: "1px solid var(--border)", fontSize: 12.5 }}>
              <span style={{ color: "var(--gold)" }}>★</span>
              <span style={{ color: "var(--text-soft)" }}>{tauriNote.text}</span>
              {openUrl && (
                <button onClick={() => openUrl(tauriNote.url)} style={{ border: "none", background: "transparent", color: "var(--blue)", padding: 0, fontSize: 12.5, textDecoration: "underline" }}>
                  See what's new
                </button>
              )}
              <button onClick={() => setTauriNote(null)} aria-label="Hide Tauri update note" style={{ marginLeft: "auto", border: "none", background: "transparent", color: "var(--text-muted)" }}>
                ×
              </button>
            </div>
          )}

          <div style={{ flex: 1, minHeight: 0 }}>
            {current ? (
              <Editor path={current.path} value={current.text} onChange={edit} onSave={save} goTo={jump?.path === current.path ? jump : undefined} command={editorCommand} />
            ) : (
              <p style={{ margin: 0, height: "100%", display: "grid", placeItems: "center", color: "var(--text-muted)" }}>Pick a file on the left to start.</p>
            )}
          </div>

          {show.output && <section aria-label="Build output" style={{ height: 200, borderTop: "1px solid var(--border)", background: "var(--panel)", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--border)", fontSize: 12, fontWeight: 500 }}>Build output</div>
            <div ref={logRef} role="log" style={{ flex: 1, padding: "10px 16px", fontFamily: "var(--font-code)", fontSize: 12, lineHeight: "19px", overflow: "auto" }}>
              {output.map((o, i) =>
                findLocation(o.line) ? (
                  <button key={i} onClick={() => openError(o.line)} title="Open this spot in the editor" style={{ display: "block", width: "100%", textAlign: "left", border: "none", background: "transparent", padding: 0, font: "inherit", whiteSpace: "pre-wrap", color: "var(--blue)", textDecoration: "underline", textUnderlineOffset: 3 }}>
                    {o.line}
                  </button>
                ) : (
                  <div key={i} style={{ whiteSpace: "pre-wrap", color: o.error ? "var(--star)" : "var(--text-soft)" }}>{o.line}</div>
                ),
              )}
            </div>
          </section>}
        </main>
        {show.tasks && tasks?.(setMessage)}
      </div>

      <footer style={{ display: "flex", gap: 18, alignItems: "center", padding: "0 14px", height: 28, background: "var(--panel)", borderTop: "1px solid var(--border)", color: "var(--text-muted)", fontSize: 11.5 }}>
        <span role="status">
          {lookOnly && "Autocomplete is off while you're just looking"}
          {!lookOnly && status === "starting" && "Starting autocomplete…"}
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
