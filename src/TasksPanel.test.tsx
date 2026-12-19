import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TasksPanel, type GitSteps } from "./TasksPanel";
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

  it("pushes the branch and opens GitHub's pull request page", async () => {
    const git = fakeGit("12-window-opens-too-small");
    render(<TasksPanel choices={[issues]} githubRepo="o/r" git={git} onMessage={vi.fn()} />);
    await screen.findByText("⎇ 12-window-opens-too-small");
    fireEvent.click(screen.getByRole("button", { name: "Send for review" }));
    await vi.waitFor(() =>
      expect(git.openUrl).toHaveBeenCalledWith("https://github.com/o/r/compare/12-window-opens-too-small?expand=1"),
    );
    expect(git.pushBranch).toHaveBeenCalledWith("12-window-opens-too-small");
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
});
