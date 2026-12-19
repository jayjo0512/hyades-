import { useEffect, useState } from "react";
import { branchForTask, type PlugChoice, type Task } from "./plugs/types";
import { ChangesView } from "./ChangesView";
import type { PrStatus } from "./prStatus";

/** The git steps the panel needs. Swappable in tests. */
export type ChangedFile = { path: string; status: "added" | "modified" | "deleted" | "renamed" };

export type GitSteps = {
  currentBranch: () => Promise<string>;
  startBranch: (name: string) => Promise<void>;
  changedFiles: () => Promise<ChangedFile[]>;
  /** One file's changes since the last commit, as a unified diff. */
  fileDiff: (path: string) => Promise<string>;
  /** Commits everything with this message. False if there was nothing to commit. */
  commitAll: (message: string) => Promise<boolean>;
  pushBranch: (name: string) => Promise<void>;
  openUrl: (url: string) => Promise<void>;
  /** Changed files that look like secrets (.env, keys, tokens). */
  secretSuspects?: () => Promise<string[]>;
  /** Asks a yes/no question. */
  confirm?: (text: string) => Promise<boolean>;
};

/** GitHub's "new pull request" page, filled in with the title and a link to the task. */
export function pullRequestUrl(repo: string, branch: string, title: string, task: { id: string } | null, isGitHubIssue: boolean): string {
  const params = new URLSearchParams({ expand: "1", title });
  if (task) params.set("body", isGitHubIssue ? `Closes #${task.id}` : `Task: ${task.id}`);
  return `https://github.com/${repo}/compare/${encodeURIComponent(branch)}?${params.toString()}`;
}

type Props = {
  choices: PlugChoice[];
  githubRepo: string | null;
  git: GitSteps;
  onMessage: (text: string) => void;
  /** Pull request status per branch, from GitHub. Left out when the project isn't on GitHub. */
  prStatuses?: (branches: string[]) => Promise<Record<string, PrStatus>>;
  /** From setup: start on an MCP plug instead of GitHub Issues. */
  preferMcpPlug?: boolean;
};

/** How often the cards check GitHub again while Hyades is open. */
const PR_REFRESH_MS = 3 * 60 * 1000;

function PrChip({ status }: { status: PrStatus }) {
  const [text, color] =
    status.state === "merged"
      ? ["✓ Done · merged", "var(--green)"]
      : status.state === "closed"
        ? [`PR #${status.number} closed`, "var(--text-muted)"]
        : status.tests === "passing"
          ? [`PR #${status.number} · ✓ tests passing`, "var(--green)"]
          : status.tests === "failing"
            ? [`PR #${status.number} · ✗ tests failing`, "var(--star)"]
            : status.tests === "running"
              ? [`PR #${status.number} · tests running…`, "var(--gold)"]
              : [`PR #${status.number} open`, "var(--blue)"];
  return <span style={{ color, fontSize: 11.5, fontWeight: 500 }}>{text}</span>;
}

type Load = { state: "loading" } | { state: "ready"; tasks: Task[] } | { state: "error"; message: string };

/** The Tasks panel: pick a task from your tracker, start work, send for review. */
export function TasksPanel({ choices, githubRepo, git, onMessage, prStatuses, preferMcpPlug }: Props) {
  const firstPlug = (preferMcpPlug && choices.find((c) => c.plug && c.id.startsWith("mcp:"))) || choices.find((c) => c.plug);
  const [plugId, setPlugId] = useState(firstPlug?.id ?? choices[0]?.id ?? "");
  // Private plugs load a moment later; switch to one if setup asked for it.
  useEffect(() => {
    if (preferMcpPlug && !plugId.startsWith("mcp:")) {
      const mcp = choices.find((c) => c.plug && c.id.startsWith("mcp:"));
      if (mcp) setPlugId(mcp.id);
    }
  }, [choices, preferMcpPlug, plugId]);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [picked, setPicked] = useState<Task | null>(null);
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<{ message: string; changed: ChangedFile[] } | null>(null);
  const [showChanges, setShowChanges] = useState(false);
  const [prs, setPrs] = useState<Record<string, PrStatus>>({});
  const [prCheck, setPrCheck] = useState(0);
  const [working, setWorking] = useState<Task | null>(null);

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

  // Each card shows its pull request: tests passing or failing, or Done once merged.
  useEffect(() => {
    if (!prStatuses || load.state !== "ready" || load.tasks.length === 0) return;
    let live = true;
    const check = () =>
      prStatuses(load.tasks.map(branchForTask)).then(
        (s) => live && setPrs(s),
        () => {},
      );
    check();
    const timer = setInterval(check, PR_REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [prStatuses, load, prCheck]);

  async function startWork() {
    if (!picked) return;
    const name = branchForTask(picked);
    setBusy(true);
    try {
      await git.startBranch(name);
      setBranch(name);
      setWorking(picked);
      onMessage(`Started work on #${picked.id} on branch ${name}`);
    } catch (e) {
      onMessage(`Couldn't start work: ${e}`);
    } finally {
      setBusy(false);
    }
  }

  /** Step 1: show the "What did you change?" box with the changed files. */
  async function openReview() {
    try {
      const changed = await git.changedFiles();
      const task = working ?? picked;
      setReview({ message: task ? `#${task.id} ${task.title}` : "", changed });
    } catch (e) {
      onMessage(`Couldn't check for changes: ${e}`);
    }
  }

  /** Step 2: commit, push, open the pull request page. One click. */
  async function sendForReview() {
    if (!review) return;
    setBusy(true);
    try {
      const suspects = (await git.secretSuspects?.()) ?? [];
      if (suspects.length > 0 && git.confirm) {
        const list = suspects.map((f) => `• ${f}`).join("\n");
        const go = await git.confirm(`These look like secrets (passwords, keys or tokens):\n\n${list}\n\nOnce they're pushed to GitHub they're hard to take back. Still commit?`);
        if (!go) {
          onMessage("Didn't commit. Move those out (or add them to .gitignore) and send again.");
          return;
        }
      }
      const committed = await git.commitAll(review.message);
      onMessage(committed ? `Committed: ${review.message}` : "Nothing new to commit. Sending what's already committed.");
      await git.pushBranch(branch);
      onMessage(`Pushed ${branch}. Opening the pull request page on GitHub…`);
      if (githubRepo) {
        const task = working ?? picked;
        await git.openUrl(pullRequestUrl(githubRepo, branch, review.message.split("\n")[0], task, choice?.id === "github"));
      }
      setReview(null);
      setShowChanges(false);
      setTimeout(() => setPrCheck((n) => n + 1), 5000); // give GitHub a moment, then look again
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
            const pr = prs[branchForTask(t)];
            const done = pr?.state === "merged";
            return (
              <button key={t.id} onClick={() => setPicked(t)} aria-pressed={on} style={{ textAlign: "left", padding: 12, borderRadius: 10, border: `1px solid ${on ? "var(--gold)" : "var(--raised)"}`, background: on ? "var(--selected)" : "var(--raised)", color: "var(--text)", display: "flex", flexDirection: "column", gap: 4, opacity: done ? 0.7 : 1 }}>
                <span style={{ display: "flex", justifyContent: "space-between", gap: 8, color: "var(--text-muted)", fontSize: 11.5 }}>
                  <span>#{t.id}</span>
                  {pr && <PrChip status={pr} />}
                </span>
                <span style={{ fontWeight: 600, textDecoration: done ? "line-through" : "none" }}>{t.title}</span>
              </button>
            );
          })}
      </div>

      <button onClick={startWork} disabled={!picked || busy} style={{ height: 44, borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600, opacity: !picked || busy ? 0.55 : 1 }}>
        {picked ? `Start work on #${picked.id}` : "Pick a task to start"}
      </button>
      {review ? (
        <div role="group" aria-label="Send for review" style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 10, background: "var(--raised)", border: "1px solid var(--border-strong)" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>
            What did you change?
            <textarea value={review.message} onChange={(e) => setReview({ ...review, message: e.target.value })} rows={3} style={{ resize: "vertical", borderRadius: 8, border: "1px solid var(--border-strong)", background: "var(--bg)", color: "var(--text)", padding: 8, font: "inherit", fontWeight: 400 }} />
          </label>
          {review.changed.length === 0 ? (
            <span style={{ color: "var(--text-muted)", fontSize: 12 }}>No new changes. Everything is already committed.</span>
          ) : (
            <button onClick={() => setShowChanges(true)} style={{ alignSelf: "flex-start", border: "none", background: "transparent", color: "var(--blue)", padding: 0, fontSize: 12, textDecoration: "underline" }}>
              Review {review.changed.length} changed file{review.changed.length === 1 ? "" : "s"}
            </button>
          )}
          <button onClick={sendForReview} disabled={busy || !review.message.trim()} style={{ height: 40, borderRadius: 8, border: "none", background: "var(--blue)", color: "var(--bg)", fontWeight: 600, opacity: busy || !review.message.trim() ? 0.55 : 1 }}>
            {busy ? "Sending…" : "Commit, push & open PR"}
          </button>
          <button onClick={() => setReview(null)} disabled={busy} style={{ height: 32, border: "none", background: "transparent", color: "var(--text-muted)" }}>
            Cancel
          </button>
        </div>
      ) : (
        <button onClick={openReview} disabled={onMain || busy} title={onMain ? "Start work on a task first" : undefined} style={{ height: 44, borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)", opacity: onMain || busy ? 0.55 : 1 }}>
          Send for review
        </button>
      )}
      <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 11.5 }}>⎇ {branch || "no git branch"}</p>
      {review && showChanges && (
        <ChangesView
          changed={review.changed}
          fileDiff={git.fileDiff}
          message={review.message}
          onMessage={(message) => setReview({ ...review, message })}
          busy={busy}
          onSend={sendForReview}
          onClose={() => setShowChanges(false)}
        />
      )}
    </aside>
  );
}
