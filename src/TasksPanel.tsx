import { useEffect, useState } from "react";
import { branchForTask, type PlugChoice, type Task } from "./plugs/types";

/** The git steps the panel needs. Swappable in tests. */
export type GitSteps = {
  currentBranch: () => Promise<string>;
  startBranch: (name: string) => Promise<void>;
  pushBranch: (name: string) => Promise<void>;
  openUrl: (url: string) => Promise<void>;
};

type Props = {
  choices: PlugChoice[];
  githubRepo: string | null;
  git: GitSteps;
  onMessage: (text: string) => void;
};

type Load = { state: "loading" } | { state: "ready"; tasks: Task[] } | { state: "error"; message: string };

/** The Tasks panel: pick a task from your tracker, start work, send for review. */
export function TasksPanel({ choices, githubRepo, git, onMessage }: Props) {
  const [plugId, setPlugId] = useState(choices.find((c) => c.plug)?.id ?? choices[0]?.id ?? "");
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [picked, setPicked] = useState<Task | null>(null);
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);

  const choice = choices.find((c) => c.id === plugId);

  useEffect(() => {
    git.currentBranch().then(setBranch, () => setBranch(""));
  }, [git]);

  useEffect(() => {
    setPicked(null);
    if (!choice?.plug) {
      setLoad({ state: "error", message: choice?.reason ?? "No task tracker is plugged in." });
      return;
    }
    setLoad({ state: "loading" });
    choice.plug.listTasks().then(
      (tasks) => setLoad({ state: "ready", tasks }),
      (e) => setLoad({ state: "error", message: String(e instanceof Error ? e.message : e) }),
    );
  }, [choice]);

  async function startWork() {
    if (!picked) return;
    const name = branchForTask(picked);
    setBusy(true);
    try {
      await git.startBranch(name);
      setBranch(name);
      onMessage(`Started work on #${picked.id} on branch ${name}`);
    } catch (e) {
      onMessage(`Couldn't start work: ${e}`);
    } finally {
      setBusy(false);
    }
  }

  async function sendForReview() {
    setBusy(true);
    try {
      await git.pushBranch(branch);
      onMessage(`Pushed ${branch}. Opening the pull request page on GitHub…`);
      if (githubRepo) await git.openUrl(`https://github.com/${githubRepo}/compare/${branch}?expand=1`);
    } catch (e) {
      onMessage(`Couldn't send for review: ${e}`);
    } finally {
      setBusy(false);
    }
  }

  const onMain = branch === "" || branch === "main" || branch === "master";

  return (
    <aside aria-label="Tasks" style={{ flex: "0 0 280px", background: "var(--panel)", borderLeft: "1px solid var(--border)", padding: 14, display: "flex", flexDirection: "column", gap: 10, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Tasks</h2>
        <label style={{ display: "flex" }}>
          <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Task tracker</span>
          <select value={plugId} onChange={(e) => setPlugId(e.target.value)} style={{ height: 30, borderRadius: 6, border: "1px solid var(--border-strong)", background: "var(--raised)", color: "var(--text-soft)", fontSize: 12, padding: "0 6px" }}>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
        {load.state === "loading" && <p style={{ margin: 0, color: "var(--text-muted)" }}>Loading tasks…</p>}
        {load.state === "error" && <p style={{ margin: 0, color: "var(--text-muted)", lineHeight: 1.5 }}>{load.message}</p>}
        {load.state === "ready" && load.tasks.length === 0 && <p style={{ margin: 0, color: "var(--text-muted)" }}>No open tasks. Nice.</p>}
        {load.state === "ready" &&
          load.tasks.map((t) => {
            const on = picked?.id === t.id;
            return (
              <button key={t.id} onClick={() => setPicked(t)} aria-pressed={on} style={{ textAlign: "left", padding: 12, borderRadius: 10, border: `1px solid ${on ? "var(--gold)" : "var(--raised)"}`, background: on ? "var(--selected)" : "var(--raised)", color: "var(--text)", display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ color: "var(--text-muted)", fontSize: 11.5 }}>#{t.id}</span>
                <span style={{ fontWeight: 600 }}>{t.title}</span>
              </button>
            );
          })}
      </div>

      <button onClick={startWork} disabled={!picked || busy} style={{ height: 44, borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600, opacity: !picked || busy ? 0.55 : 1 }}>
        {picked ? `Start work on #${picked.id}` : "Pick a task to start"}
      </button>
      <button onClick={sendForReview} disabled={onMain || busy} title={onMain ? "Start work on a task first" : undefined} style={{ height: 44, borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)", opacity: onMain || busy ? 0.55 : 1 }}>
        Send for review
      </button>
      <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 11.5 }}>⎇ {branch || "no git branch"}</p>
    </aside>
  );
}
