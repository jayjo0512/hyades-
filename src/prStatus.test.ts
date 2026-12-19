import { describe, expect, it } from "vitest";
import { fetchPrStatuses, summarizeChecks } from "./prStatus";

describe("summarizeChecks", () => {
  it("says failing if any test failed", () => {
    expect(summarizeChecks([{ status: "completed", conclusion: "success" }, { status: "completed", conclusion: "failure" }])).toBe("failing");
  });
  it("says running while tests are still going", () => {
    expect(summarizeChecks([{ status: "completed", conclusion: "success" }, { status: "in_progress", conclusion: null }])).toBe("running");
  });
  it("says passing when everything passed", () => {
    expect(summarizeChecks([{ status: "completed", conclusion: "success" }, { status: "completed", conclusion: "skipped" }])).toBe("passing");
  });
});

describe("fetchPrStatuses", () => {
  const pulls = [
    { number: 7, html_url: "https://github.com/o/r/pull/7", state: "open", merged_at: null, head: { ref: "12-window", sha: "abc" } },
    { number: 5, html_url: "https://github.com/o/r/pull/5", state: "closed", merged_at: "2026-12-18T00:00:00Z", head: { ref: "9-dark-mode", sha: "def" } },
    { number: 4, html_url: "x", state: "open", merged_at: null, head: { ref: "someone-elses-branch", sha: "zzz" } },
  ];
  const fake = (async (url: string) => {
    if (url.includes("/pulls?")) return new Response(JSON.stringify(pulls));
    if (url.includes("/commits/abc/check-runs")) return new Response(JSON.stringify({ check_runs: [{ status: "completed", conclusion: "success" }] }));
    return new Response("", { status: 404 });
  }) as unknown as typeof fetch;

  it("finds each task's pull request, its tests, and whether it merged", async () => {
    const s = await fetchPrStatuses("o/r", ["12-window", "9-dark-mode", "3-nothing-yet"], fake);
    expect(s["12-window"]).toEqual({ number: 7, url: "https://github.com/o/r/pull/7", state: "open", tests: "passing" });
    expect(s["9-dark-mode"].state).toBe("merged");
    expect(s["3-nothing-yet"]).toBeUndefined();
    expect(s["someone-elses-branch"]).toBeUndefined();
  });
});
