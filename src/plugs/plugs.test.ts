import { describe, expect, it } from "vitest";
import { branchForTask } from "./types";
import { githubIssuesPlug } from "./githubIssues";

describe("branchForTask", () => {
  it("makes a short, safe branch name from the task", () => {
    expect(branchForTask({ id: "12", title: "Window opens too small on launch!" })).toBe(
      "12-window-opens-too-small-on-launch",
    );
    expect(branchForTask({ id: "HYD-7", title: "Café ★ menu; rm -rf" })).toBe("hyd-7-cafe-menu-rm-rf");
  });
});

describe("GitHub Issues plug", () => {
  it("lists open issues and leaves out pull requests", async () => {
    const fake = (async () =>
      new Response(
        JSON.stringify([
          { number: 12, title: "Window opens too small", html_url: "https://github.com/o/r/issues/12" },
          { number: 13, title: "A pull request", html_url: "x", pull_request: {} },
        ]),
      )) as unknown as typeof fetch;
    const tasks = await githubIssuesPlug("o/r", fake).listTasks();
    expect(tasks).toEqual([{ id: "12", title: "Window opens too small", url: "https://github.com/o/r/issues/12" }]);
  });

  it("explains when GitHub says no", async () => {
    const fake = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    await expect(githubIssuesPlug("o/private", fake).listTasks()).rejects.toThrow("GitHub said 404 for o/private");
  });
});

import { mcpPlug } from "./mcpPlug";

describe("MCP plug", () => {
  it("asks the Rust side for that plug's tasks", async () => {
    const ask = async (id: string) => [{ id: "T-0012", title: `from ${id}` }];
    const plug = mcpPlug("mytracker", "My Tracker", ask);
    expect(plug.name).toBe("My Tracker");
    expect(await plug.listTasks()).toEqual([{ id: "T-0012", title: "from mytracker" }]);
  });
});
