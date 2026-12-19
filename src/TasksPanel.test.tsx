import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TasksPanel, pullRequestUrl, type GitSteps } from "./TasksPanel";
import type { PlugChoice } from "./plugs/types";

const issues: PlugChoice = {
  id: "github",
  name: "GitHub Issues",
  plug: { name: "GitHub Issues", listTasks: () => Promise.resolve([{ id: "12", title: "Window opens too small" }]) },
};

function fakeGit(start = "main"): GitSteps & { branch: string } {
  const g = {
    branch: start,
    currentBranch: () => Promise.resolve(g.branch),
    startBranch: vi.fn(async (name: string) => {
      g.branch = name;
    }),
    changedFiles: vi.fn(() => Promise.resolve([{ path: "src/lib.rs", status: "modified" as const }])),
    commitAll: vi.fn(() => Promise.resolve(true)),
    fileDiff: () => Promise.resolve("@@ -1,1 +1,1 @@\n-small window\n+big window"),
    pushBranch: vi.fn(() => Promise.resolve()),
    openUrl: vi.fn(() => Promise.resolve()),
  };
  return g;
}

describe("TasksPanel", () => {
  it("lists the tracker's open tasks", async () => {
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={fakeGit()} onMessage={vi.fn()} />);
    expect(await screen.findByText("Window opens too small")).toBeTruthy();
  });

  it("starts a branch named after the task you pick", async () => {
    const git = fakeGit();
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={git} onMessage={vi.fn()} />);
    fireEvent.click(await screen.findByText("Window opens too small"));
    fireEvent.click(screen.getByRole("button", { name: "Start work on #12" }));
    expect(await screen.findByText("⎇ 12-window-opens-too-small")).toBeTruthy();
    expect(git.startBranch).toHaveBeenCalledWith("12-window-opens-too-small");
  });

  it("asks what you changed, then commits, pushes and opens the pull request", async () => {
    const git = fakeGit();
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={git} onMessage={vi.fn()} />);
    fireEvent.click(await screen.findByText("Window opens too small"));
    fireEvent.click(screen.getByRole("button", { name: "Start work on #12" }));
    await screen.findByText("⎇ 12-window-opens-too-small");

    fireEvent.click(screen.getByRole("button", { name: "Send for review" }));
    const box = await screen.findByLabelText("What did you change?");
    expect((box as HTMLTextAreaElement).value).toBe("#12 Window opens too small");
    expect(screen.getByRole("button", { name: "Review 1 changed file" })).toBeTruthy();
    fireEvent.change(box, { target: { value: "Make the window bigger on launch" } });
    fireEvent.click(screen.getByRole("button", { name: "Commit, push & open PR" }));

    await vi.waitFor(() => expect(git.openUrl).toHaveBeenCalled());
    expect(git.commitAll).toHaveBeenCalledWith("Make the window bigger on launch");
    expect(git.pushBranch).toHaveBeenCalledWith("12-window-opens-too-small");
    expect(git.openUrl).toHaveBeenCalledWith(
      "https://github.com/o/r/compare/12-window-opens-too-small?expand=1&title=Make+the+window+bigger+on+launch&body=Closes+%2312",
    );
  });

  it("won't commit without a message", async () => {
    const git = fakeGit("12-window-opens-too-small");
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={git} onMessage={vi.fn()} />);
    await screen.findByText("⎇ 12-window-opens-too-small");
    fireEvent.click(screen.getByRole("button", { name: "Send for review" }));
    fireEvent.change(await screen.findByLabelText("What did you change?"), { target: { value: "  " } });
    expect((screen.getByRole("button", { name: "Commit, push & open PR" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("won't send main for review", async () => {
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={fakeGit("main")} onMessage={vi.fn()} />);
    await screen.findByText("⎇ main");
    expect((screen.getByRole("button", { name: "Send for review" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("explains why a tracker isn't available", async () => {
    const notGithub: PlugChoice = { id: "github", name: "GitHub Issues", plug: null, reason: "This project isn't on GitHub." };
    render(<TasksPanel choices={[notGithub]} githubRepo={null} git={fakeGit()} onMessage={vi.fn()} />);
    expect(await screen.findByText("This project isn't on GitHub.")).toBeTruthy();
  });

  it("links non-GitHub tasks in the pull request instead of closing them", () => {
    expect(pullRequestUrl("o/r", "t-0012-x", "Fix it", { id: "T-0012" }, false)).toBe(
      "https://github.com/o/r/compare/t-0012-x?expand=1&title=Fix+it&body=Task%3A+T-0012",
    );
  });

  it("opens the changes view from the send box", async () => {
    const git = fakeGit("12-window-opens-too-small");
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={git} onMessage={vi.fn()} />);
    await screen.findByText("⎇ 12-window-opens-too-small");
    fireEvent.click(screen.getByRole("button", { name: "Send for review" }));
    fireEvent.click(await screen.findByRole("button", { name: "Review 1 changed file" }));
    expect(await screen.findByRole("dialog", { name: "Review changes" })).toBeTruthy();
    expect(await screen.findByText("big window")).toBeTruthy();
  });

  it("shows each task's pull request tests on its card", async () => {
    const prStatuses = () => Promise.resolve({ "12-window-opens-too-small": { number: 7, url: "u", state: "open" as const, tests: "failing" as const } });
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={fakeGit()} onMessage={vi.fn()} prStatuses={prStatuses} />);
    expect(await screen.findByText("PR #7 · ✗ tests failing")).toBeTruthy();
  });

  it("flips a task's card to Done once its pull request is merged", async () => {
    const prStatuses = () => Promise.resolve({ "12-window-opens-too-small": { number: 7, url: "u", state: "merged" as const, tests: "none" as const } });
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={fakeGit()} onMessage={vi.fn()} prStatuses={prStatuses} />);
    expect(await screen.findByText("✓ Done · merged")).toBeTruthy();
  });

  it("starts on a private MCP plug when setup said so", async () => {
    const mine: PlugChoice = { id: "mcp:mine", name: "My Tracker", plug: { name: "My Tracker", listTasks: () => Promise.resolve([{ id: "T-0001", title: "From my tracker" }]) } };
    render(<TasksPanel choices={[issues, mine]} githubRepo="o/r" git={fakeGit()} onMessage={vi.fn()} preferMcpPlug />);
    expect(await screen.findByText("From my tracker")).toBeTruthy();
  });
  it("asks before committing files that look like secrets, and stops if you say no", async () => {
    const git = { ...fakeGit(), secretSuspects: vi.fn(async () => [".env"]), confirm: vi.fn(async (_text: string) => false) };
    const onMessage = vi.fn();
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={git} onMessage={onMessage} />);
    fireEvent.click(await screen.findByText("Window opens too small"));
    fireEvent.click(screen.getByRole("button", { name: "Start work on #12" }));
    await screen.findByText("⎇ 12-window-opens-too-small");
    fireEvent.click(screen.getByRole("button", { name: "Send for review" }));
    await screen.findByLabelText("What did you change?");
    fireEvent.click(screen.getByRole("button", { name: "Commit, push & open PR" }));

    await vi.waitFor(() => expect(git.confirm).toHaveBeenCalled());
    expect(git.confirm.mock.calls[0][0]).toContain(".env");
    expect(git.commitAll).not.toHaveBeenCalled();
    expect(git.pushBranch).not.toHaveBeenCalled();
  });

  it("commits anyway when you say yes to the secrets question", async () => {
    const git = { ...fakeGit(), secretSuspects: vi.fn(async () => [".env"]), confirm: vi.fn(async (_text: string) => true) };
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={git} onMessage={vi.fn()} />);
    fireEvent.click(await screen.findByText("Window opens too small"));
    fireEvent.click(screen.getByRole("button", { name: "Start work on #12" }));
    await screen.findByText("⎇ 12-window-opens-too-small");
    fireEvent.click(screen.getByRole("button", { name: "Send for review" }));
    await screen.findByLabelText("What did you change?");
    fireEvent.click(screen.getByRole("button", { name: "Commit, push & open PR" }));
    await vi.waitFor(() => expect(git.commitAll).toHaveBeenCalled());
  });
});
