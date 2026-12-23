import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const calls: string[] = [];
let trusted = false;
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn((cmd: string) => {
    calls.push(cmd);
    if (cmd === "project_trusted") return Promise.resolve(trusted);
    if (cmd === "list_dir" || cmd === "list_mcp_plugs") return Promise.resolve([]);
    if (cmd === "check_tools") return Promise.resolve({ rust: true, node: true, rust_analyzer: true, xcode: true });
    return Promise.resolve(null);
  }),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));
vi.mock("./CodeEditor", () => ({ CodeEditor: () => null }));
vi.mock("./monacoSetup", () => ({ monaco: { lsp: { MonacoLspClient: class {} } } }));
vi.mock("./tauriVersions", () => ({ checkTauriVersions: () => Promise.resolve(null) }));

import App from "./App";
import { saveSettings, settingsFor } from "./setup/settings";
import { saveRecents } from "./recentProjects";

const RUNS_CODE = ["lsp_start", "run_app", "build_app", "install_missing_packages", "git_current_branch", "git_github_repo"];
const ranCode = () => calls.filter((c) => RUNS_CODE.includes(c));

beforeEach(() => {
  calls.length = 0;
  trusted = false;
  saveSettings(settingsFor("solo"));
  saveRecents([{ name: "stranger", path: "/p/stranger" }]);
});

async function openIt() {
  render(<App menuBus={() => () => {}} />);
  fireEvent.click(screen.getByRole("img", { name: "Hyades is opening" }));
  fireEvent.click(await screen.findByText("stranger"));
}

it("asks before anything in a new project can run", async () => {
  await openIt();
  expect(await screen.findByText("Do you trust stranger?")).toBeTruthy();
  expect(ranCode()).toEqual([]);
});

it("lets you look around with Run, Build and autocomplete off", async () => {
  await openIt();
  fireEvent.click(await screen.findByRole("button", { name: "Just look around" }));
  expect(await screen.findByText(/Nothing in this project will run/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Run" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Build" }) as HTMLButtonElement).disabled).toBe(true);
  expect(ranCode()).toEqual([]);
});

it("saves a yes, gets the project ready and turns everything on", async () => {
  await openIt();
  fireEvent.click(await screen.findByRole("button", { name: "Yes, I trust it" }));
  expect(((await screen.findByRole("button", { name: "Run" })) as HTMLButtonElement).disabled).toBe(false);
  expect(calls.indexOf("trust_project")).toBeLessThan(calls.indexOf("install_missing_packages"));
  await vi.waitFor(() => expect(calls).toContain("lsp_start"));
});

it("doesn't ask again once you've said yes", async () => {
  trusted = true;
  await openIt();
  expect(await screen.findByRole("button", { name: "Run" })).toBeTruthy();
  expect(screen.queryByText("Do you trust stranger?")).toBeNull();
});
