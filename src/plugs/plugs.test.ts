import { describe, expect, it, vi } from "vitest";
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
  function steps(needsOk: string | null, confirmAnswer = true) {
    return {
      needsOk: vi.fn(async () => needsOk),
      approve: vi.fn(async () => {}),
      tasks: vi.fn(async (id: string) => [{ id: "T-0012", title: `from ${id}` }]),
      confirm: vi.fn(async (_text: string) => confirmAnswer),
    };
  }

  it("asks the Rust side for that plug's tasks", async () => {
    const s = steps(null);
    const plug = mcpPlug("mytracker", "My Tracker", s);
    expect(plug.name).toBe("My Tracker");
    expect(await plug.listTasks()).toEqual([{ id: "T-0012", title: "from mytracker" }]);
    expect(s.confirm).not.toHaveBeenCalled();
  });

  it("asks before running a plug's command the first time and remembers the OK", async () => {
    const s = steps("/usr/local/bin/tracker --mcp");
    await mcpPlug("mytracker", "My Tracker", s).listTasks();
    expect(s.confirm.mock.calls[0][0]).toContain("/usr/local/bin/tracker --mcp");
    expect(s.approve).toHaveBeenCalledWith("mytracker");
    expect(s.tasks).toHaveBeenCalled();
  });

  it("doesn't run the plug when you say not now", async () => {
    const s = steps("/usr/local/bin/tracker --mcp", false);
    await expect(mcpPlug("mytracker", "My Tracker", s).listTasks()).rejects.toThrow('Didn\'t run "My Tracker"');
    expect(s.approve).not.toHaveBeenCalled();
    expect(s.tasks).not.toHaveBeenCalled();
  });
});
