import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Workshop, type EditorProps } from "./Workshop";
import type { ProjectApi } from "./projectApi";
import type { Autocomplete } from "./autocomplete";
import type { OutputLine, Runner } from "./runner";
import type { Remote } from "./remote";

// A stand-in for Monaco: a plain text box with a Save button.
function FakeEditor({ value, onChange, onSave, goTo }: EditorProps) {
  return (
    <div>
      {goTo && <span>cursor at line {goTo.line}, column {goTo.column}</span>}
      <textarea aria-label="code" value={value} onChange={(e) => onChange(e.target.value)} />
      <button onClick={onSave}>Save</button>
    </div>
  );
}

function fakeApi(): ProjectApi {
  return {
    listDir: () => Promise.resolve([{ name: "lib.rs", path: "/p/lib.rs", is_dir: false }]),
    readFile: () => Promise.resolve("fn main() {}"),
    writeFile: vi.fn(() => Promise.resolve()),
  };
}

const project = { name: "demo", path: "/p" };
// A stand-in for running the app: tests push lines and exit codes by hand.
function fakeRunner() {
  let out: (l: OutputLine) => void = () => {};
  let exit: (c: number | null) => void = () => {};
  const r = {
    run: vi.fn(() => Promise.resolve()),
    build: vi.fn(() => Promise.resolve()),
    stop: vi.fn(() => Promise.resolve()),
    onOutput: (cb: (l: OutputLine) => void) => ((out = cb), () => {}),
    onExit: (cb: (c: number | null) => void) => ((exit = cb), () => {}),
    print: (line: string, error = false) => out({ line, error }),
    finish: (code: number | null) => exit(code),
  };
  return r satisfies Runner & object;
}

const ready: Autocomplete = { start: () => Promise.resolve("ready"), install: () => Promise.resolve() };

describe("Workshop", () => {
  it("opens a file in the editor with its own tab", async () => {
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
    expect(await screen.findByDisplayValue("fn main() {}")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "lib.rs" })).toBeTruthy();
  });

  it("marks unsaved changes and saves them", async () => {
    const api = fakeApi();
    render(<Workshop project={project} api={api} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
    fireEvent.change(await screen.findByLabelText("code"), { target: { value: "fn main() { run() }" } });
    expect(screen.getByLabelText("unsaved changes")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved lib.rs")).toBeTruthy();
    expect(api.writeFile).toHaveBeenCalledWith("/p/lib.rs", "fn main() { run() }");
    expect(screen.queryByLabelText("unsaved changes")).toBeNull();
  });

  it("closes a file's tab", async () => {
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
    fireEvent.click(await screen.findByRole("button", { name: "Close lib.rs" }));
    expect(screen.getByText("Pick a file on the left to start.")).toBeTruthy();
  });

  it("says when autocomplete is ready", async () => {
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} onClose={vi.fn()} />);
    expect(await screen.findByText(/Autocomplete ready/)).toBeTruthy();
  });

  it("installs rust-analyzer when it's missing, then turns autocomplete on", async () => {
    let installed = false;
    const autocomplete: Autocomplete = {
      start: () => Promise.resolve(installed ? "ready" : "missing"),
      install: vi.fn(() => {
        installed = true;
        return Promise.resolve();
      }),
    };
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={autocomplete} runner={fakeRunner()} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Install" }));
    expect(autocomplete.install).toHaveBeenCalled();
    expect(await screen.findByText(/Autocomplete ready/)).toBeTruthy();
  });

  it("shows the Tasks panel and lets it write to Build output", async () => {
    const tasks = (log: (t: string) => void) => <button onClick={() => log("Started work on #12")}>Fake tasks</button>;
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} tasks={tasks} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fake tasks" }));
    expect(await screen.findByText("Started work on #12")).toBeTruthy();
  });

  it("runs the app and shows its output as it builds", async () => {
    const runner = fakeRunner();
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={runner} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(runner.run).toHaveBeenCalled();
    expect(await screen.findByText("Running demo")).toBeTruthy();
    act(() => runner.print("Compiling hyades-demo v0.1.0"));
    expect(screen.getByText("Compiling hyades-demo v0.1.0")).toBeTruthy();
  });

  it("stops the app with the Stop button", async () => {
    const runner = fakeRunner();
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={runner} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("Running demo");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(runner.stop).toHaveBeenCalled();
    act(() => runner.finish(null));
    expect(await screen.findByText("■ Stopped.")).toBeTruthy();
  });

  it("shows build errors in a warning color", async () => {
    const runner = fakeRunner();
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={runner} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Build" }));
    act(() => runner.print("error[E0425]: cannot find value `x`", true));
    act(() => runner.finish(101));
    expect(await screen.findByText("Stopped with errors")).toBeTruthy();
    expect(screen.getByText("✗ Ended with code 101.")).toBeTruthy();
  });

  it("opens a file when Claude asks through MCP", async () => {
    let open: (p: string) => void = () => {};
    const remote: Remote = { onOpenFile: (cb) => ((open = cb), () => {}), onFileUpdated: () => () => {}, onRunStarted: () => () => {} };
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} remote={remote} onClose={vi.fn()} />);
    await act(async () => open("/p/lib.rs"));
    expect(await screen.findByRole("tab", { name: "lib.rs" })).toBeTruthy();
  });

  it("refreshes an open file Claude saved, without losing unsaved typing elsewhere", async () => {
    let updated: (p: string) => void = () => {};
    const api = fakeApi();
    const remote: Remote = { onOpenFile: () => () => {}, onFileUpdated: (cb) => ((updated = cb), () => {}), onRunStarted: () => () => {} };
    render(<Workshop project={project} api={api} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} remote={remote} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
    await screen.findByDisplayValue("fn main() {}");
    api.readFile = () => Promise.resolve("fn main() { hello() }");
    await act(async () => updated("/p/lib.rs"));
    expect(await screen.findByDisplayValue("fn main() { hello() }")).toBeTruthy();
    expect(screen.getByText("Claude saved lib.rs")).toBeTruthy();
  });

  it("shows Running when Claude presses Run", async () => {
    let started: (t: "dev" | "build") => void = () => {};
    const remote: Remote = { onOpenFile: () => () => {}, onFileUpdated: () => () => {}, onRunStarted: (cb) => ((started = cb), () => {}) };
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} remote={remote} onClose={vi.fn()} />);
    await act(async () => started("dev"));
    expect(await screen.findByText("Running demo")).toBeTruthy();
  });

  it("opens the file and line when you click an error", async () => {
    const runner = fakeRunner();
    const api = fakeApi();
    api.readFile = (path: string) => (path === "/p/src-tauri/src/lib.rs" ? Promise.resolve("fn main() {}") : Promise.reject("missing"));
    render(<Workshop project={project} api={api} Editor={FakeEditor} autocomplete={ready} runner={runner} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    act(() => runner.print("error[E0425]: cannot find value `x` in this scope", true));
    act(() => runner.print("  --> src/lib.rs:12:5", true));
    fireEvent.click(await screen.findByRole("button", { name: "--> src/lib.rs:12:5" }));
    expect(await screen.findByText("cursor at line 12, column 5")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "lib.rs" })).toBeTruthy();
  });
  it("shows a note when the project's Tauri is out of date, with a link to what's new", async () => {
    const openUrl = vi.fn();
    const check = () => Promise.resolve({ text: "Tauri 2.13 is out (this project uses tauri crate 2.8). Want to update?", url: "https://github.com/tauri-apps/tauri/releases" });
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} onClose={vi.fn()} tauriCheck={check} openUrl={openUrl} />);
    expect(await screen.findByText(/Tauri 2.13 is out/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See what's new" }));
    expect(openUrl).toHaveBeenCalledWith("https://github.com/tauri-apps/tauri/releases");
    fireEvent.click(screen.getByRole("button", { name: "Hide Tauri update note" }));
    expect(screen.queryByText(/Tauri 2.13 is out/)).toBeNull();
  });

  it("offers Set up my Mac inside a project when Rust is missing", async () => {
    const has = { rust: false, node: true, xcode: true };
    const tools = { check: vi.fn(async () => ({ ...has })), install: vi.fn(async () => void (has.rust = true)) };
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={fakeRunner()} onClose={vi.fn()} tools={tools} />);
    expect(await screen.findByText(/Still needed: Rust/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Set up my Mac" }));
    await vi.waitFor(() => expect(screen.queryByText(/Still needed/)).toBeNull());
    expect(tools.install).toHaveBeenCalledWith("rust");
  });

  it("checks for missing tools again when a run fails", async () => {
    const tools = { check: vi.fn(async () => ({ rust: true, node: true, xcode: true })), install: vi.fn() };
    const runner = fakeRunner();
    render(<Workshop project={project} api={fakeApi()} Editor={FakeEditor} autocomplete={ready} runner={runner} onClose={vi.fn()} tools={tools} />);
    await vi.waitFor(() => expect(tools.check).toHaveBeenCalledTimes(1));
    act(() => runner.finish(101));
    await vi.waitFor(() => expect(tools.check).toHaveBeenCalledTimes(2));
  });

  describe("Mac menu bar", () => {
    function setup() {
      const api = fakeApi();
      const runner = fakeRunner();
      const seen: string[] = [];
      function SpyEditor(props: EditorProps) {
        if (props.command) seen.push(props.command.name);
        return <FakeEditor {...props} />;
      }
      const view = render(<Workshop project={project} api={api} Editor={SpyEditor} autocomplete={ready} runner={runner} onClose={vi.fn()} menu={null} />);
      let key = 0;
      const click = (id: string) => view.rerender(<Workshop project={project} api={api} Editor={SpyEditor} autocomplete={ready} runner={runner} onClose={vi.fn()} menu={{ id, key: ++key }} />);
      return { api, runner, seen, click };
    }

    it("⌘R runs and ⌘. stops", async () => {
      const { runner, click } = setup();
      click("run");
      await vi.waitFor(() => expect(runner.run).toHaveBeenCalled());
      click("stop");
      await vi.waitFor(() => expect(runner.stop).toHaveBeenCalled());
    });

    it("⌘B builds a release", async () => {
      const { runner, click } = setup();
      click("build");
      await vi.waitFor(() => expect(runner.build).toHaveBeenCalled());
    });

    it("File → Save saves the open file", async () => {
      const { api, click } = setup();
      fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
      fireEvent.change(await screen.findByLabelText("code"), { target: { value: "fn main() { 1 }" } });
      click("save");
      await vi.waitFor(() => expect(api.writeFile).toHaveBeenCalledWith("/p/lib.rs", "fn main() { 1 }"));
    });

    it("File → Close File closes the tab", async () => {
      const { click } = setup();
      fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
      await screen.findByRole("tab", { name: "lib.rs" });
      click("close_file");
      await vi.waitFor(() => expect(screen.queryByRole("tab", { name: "lib.rs" })).toBeNull());
    });

    it("Edit → Find and Go to Line reach the editor", async () => {
      const { seen, click } = setup();
      fireEvent.click(await screen.findByRole("button", { name: "lib.rs" }));
      await screen.findByLabelText("code");
      click("find");
      click("go_to_line");
      await vi.waitFor(() => expect(seen).toEqual(expect.arrayContaining(["find", "goToLine"])));
    });

    it("View hides and shows the files and Build output", async () => {
      const { click } = setup();
      await screen.findByRole("button", { name: "lib.rs" });
      click("toggle_files");
      await vi.waitFor(() => expect(screen.queryByRole("button", { name: "lib.rs" })).toBeNull());
      click("toggle_output");
      await vi.waitFor(() => expect(screen.queryByLabelText("Build output")).toBeNull());
      click("toggle_output");
      expect(await screen.findByLabelText("Build output")).toBeTruthy();
    });
  });
});
