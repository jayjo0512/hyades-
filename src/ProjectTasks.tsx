import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ask } from "@tauri-apps/plugin-dialog";
import { TasksPanel, type GitSteps } from "./TasksPanel";
import { githubIssuesPlug } from "./plugs/githubIssues";
import { mcpPlug } from "./plugs/mcpPlug";
import { fetchPrStatuses } from "./prStatus";
import type { PlugChoice } from "./plugs/types";

/** Wires the Tasks panel to the real project: its git repo and its plugs. */
export function ProjectTasks({ root, onMessage, preferMcpPlug }: { root: string; onMessage: (text: string) => void; preferMcpPlug?: boolean }) {
  const [repo, setRepo] = useState<string | null | undefined>(undefined);
  const [mcpPlugs, setMcpPlugs] = useState<{ id: string; name: string }[]>([]);

  // Private trackers set up on this Mac (plugs.json), e.g. one you built yourself.
  useEffect(() => {
    invoke<{ id: string; name: string }[]>("list_mcp_plugs").then(setMcpPlugs, () => setMcpPlugs([]));
  }, []);

  useEffect(() => {
    invoke<string | null>("git_github_repo", { root }).then(setRepo, () => setRepo(null));
  }, [root]);

  const git = useMemo<GitSteps>(
    () => ({
      currentBranch: () => invoke("git_current_branch", { root }),
      startBranch: (name) => invoke("git_start_branch", { root, name }),
      changedFiles: () => invoke("git_changed_files", { root }),
      commitAll: (message) => invoke("git_commit_all", { root, message }),
      fileDiff: (path) => invoke("git_file_diff", { root, path }),
      pushBranch: (name) => invoke("git_push_branch", { root, name }),
      openUrl: (url) => openUrl(url),
      secretSuspects: () => invoke("git_secret_suspects", { root }),
      confirm: (text) => ask(text, { title: "Hold on", kind: "warning", okLabel: "Commit anyway", cancelLabel: "Don't commit" }),
    }),
    [root],
  );

  const choices = useMemo<PlugChoice[]>(
    () => [
      repo
        ? { id: "github", name: "GitHub Issues", plug: githubIssuesPlug(repo) }
        : { id: "github", name: "GitHub Issues", plug: null, reason: "This project isn't on GitHub, so there are no issues to show." },
      ...mcpPlugs.map((p) => ({ id: `mcp:${p.id}`, name: p.name, plug: mcpPlug(p.id, p.name) })),
    ],
    [repo, mcpPlugs],
  );

  const prStatuses = useMemo(() => (repo ? (branches: string[]) => fetchPrStatuses(repo, branches) : undefined), [repo]);

  // Wait for the GitHub check. This sits below every hook on purpose: returning
  // early above a hook changes React's hook count and blanks the window.
  if (repo === undefined) return null;

  return <TasksPanel choices={choices} githubRepo={repo} git={git} onMessage={onMessage} prStatuses={prStatuses} preferMcpPlug={preferMcpPlug} />;
}
