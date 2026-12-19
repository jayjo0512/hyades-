import type { Task, TaskPlug } from "./types";

type GitHubIssue = { number: number; title: string; html_url: string; pull_request?: unknown };

/**
 * The GitHub Issues plug: the open issues of the project's GitHub repo.
 * Public repos only for now (no sign-in yet); GitHub allows 60 lookups an
 * hour that way, which is plenty for a Tasks panel.
 */
export function githubIssuesPlug(repo: string, fetcher: typeof fetch = fetch): TaskPlug {
  return {
    name: "GitHub Issues",
    async listTasks() {
      const res = await fetcher(`https://api.github.com/repos/${repo}/issues?state=open&per_page=30`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error(`GitHub said ${res.status} for ${repo}`);
      const issues = (await res.json()) as GitHubIssue[];
      return issues
        .filter((i) => !i.pull_request) // GitHub lists pull requests as issues too
        .map((i): Task => ({ id: String(i.number), title: i.title, url: i.html_url }));
    },
  };
}
