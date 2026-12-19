import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { TasksPanel, type GitSteps } from "./TasksPanel";
import { githubIssuesPlug } from "./plugs/githubIssues";
import type { PlugChoice } from "./plugs/types";

/** Wires the Tasks panel to the real project: its git repo and its plugs. */
export function ProjectTasks({ root, onMessage }: { root: string; onMessage: (text: string) => void }) {
  const [repo, setRepo] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    invoke<string | null>("git_github_repo", { root }).then(setRepo, () => setRepo(null));
  }, [root]);

  const git = useMemo<GitSteps>(
    () => ({
      currentBranch: () => invoke("git_current_branch", { root }),
      startBranch: (name) => invoke("git_start_branch", { root, name }),
      pushBranch: (name) => invoke("git_push_branch", { root, name }),
      openUrl: (url) => openUrl(url),
    }),
    [root],
  );

  const choices = useMemo<PlugChoice[]>(
    () => [
      repo
        ? { id: "github", name: "GitHub Issues", plug: githubIssuesPlug(repo) }
        : { id: "github", name: "GitHub Issues", plug: null, reason: "This project isn't on GitHub, so there are no issues to show." },
    ],
    [repo],
  );

  if (repo === undefined) return null;
  return <TasksPanel choices={choices} githubRepo={repo} git={git} onMessage={onMessage} />;
}
