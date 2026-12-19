/** How a task's pull request is doing on GitHub. */
export type PrStatus = {
  number: number;
  url: string;
  state: "open" | "merged" | "closed";
  tests: "passing" | "failing" | "running" | "none";
};

type GitHubPull = { number: number; html_url: string; state: "open" | "closed"; merged_at: string | null; head: { ref: string; sha: string } };
type CheckRun = { status: string; conclusion: string | null };

/** Sums up a commit's GitHub tests: any failure wins, then anything still running. */
export function summarizeChecks(runs: CheckRun[]): PrStatus["tests"] {
  if (runs.length === 0) return "none";
  if (runs.some((r) => r.status === "completed" && ["failure", "timed_out", "cancelled", "action_required"].includes(r.conclusion ?? ""))) return "failing";
  if (runs.some((r) => r.status !== "completed")) return "running";
  return "passing";
}

/**
 * Pull request status for each branch we care about. One request lists
 * the repo's recent PRs; open ones also get their tests checked. That
 * keeps well inside GitHub's 60 lookups an hour without signing in.
 */
export async function fetchPrStatuses(repo: string, branches: string[], fetcher: typeof fetch = fetch): Promise<Record<string, PrStatus>> {
  const get = async <T>(path: string): Promise<T> => {
    const res = await fetcher(`https://api.github.com/repos/${repo}/${path}`, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) throw new Error(`GitHub said ${res.status}`);
    return res.json() as Promise<T>;
  };
  const wanted = new Set(branches);
  const pulls = (await get<GitHubPull[]>("pulls?state=all&per_page=50&sort=updated&direction=desc")).filter((p) => wanted.has(p.head.ref));

  const result: Record<string, PrStatus> = {};
  for (const p of pulls) {
    if (result[p.head.ref]) continue; // newest PR for a branch wins
    const state = p.merged_at ? "merged" : p.state === "open" ? "open" : "closed";
    let tests: PrStatus["tests"] = "none";
    if (state === "open") {
      const checks = await get<{ check_runs: CheckRun[] }>(`commits/${p.head.sha}/check-runs`).catch(() => ({ check_runs: [] }));
      tests = summarizeChecks(checks.check_runs);
    }
    result[p.head.ref] = { number: p.number, url: p.html_url, state, tests };
  }
  return result;
}
