import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn((cmd: string) => {
    if (cmd === "list_mcp_plugs") return Promise.resolve([]);
    if (cmd === "git_github_repo") return Promise.resolve(null);
    return Promise.resolve(null);
  }),
}));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ ask: vi.fn() }));
vi.mock("./TasksPanel", () => ({ TasksPanel: () => <div>tasks panel</div> }));

import { ProjectTasks } from "./ProjectTasks";

describe("ProjectTasks", () => {
  it("shows the tasks panel once the GitHub check finishes, without crashing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ProjectTasks root="/p/test-app" onMessage={vi.fn()} />);
    expect(await screen.findByText("tasks panel")).toBeTruthy();
  });
});
