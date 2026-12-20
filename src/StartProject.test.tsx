import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Welcome } from "./Welcome";
import { StartProject, validName } from "./StartProject";

const found = () => Promise.resolve({ rust: true, node: true, xcode: true });

function steps(folder: string | null = "/Users/j/Projects") {
  return {
    pickFolder: vi.fn(async () => folder),
    create: vi.fn(async (parent: string, name: string) => `${parent}/${name}`),
    clone: vi.fn(async (parent: string, repo: string) => `${parent}/${repo.split("/").pop()}`),
  };
}

function welcome(s: ReturnType<typeof steps>, onOpenPath = vi.fn()) {
  render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={found} start={s} onOpenPath={onOpenPath} />);
  return onOpenPath;
}

describe("New Tauri project and Clone from GitHub", () => {
  it("makes a new project where you pick and opens it", async () => {
    const s = steps();
    const onOpenPath = welcome(s);
    fireEvent.click(screen.getByRole("button", { name: "＋ New Tauri project" }));
    fireEvent.change(screen.getByLabelText("Name your app"), { target: { value: "My App" } });
    fireEvent.click(screen.getByRole("button", { name: "Create…" }));
    await vi.waitFor(() => expect(onOpenPath).toHaveBeenCalledWith("/Users/j/Projects/my-app"));
    expect(s.create).toHaveBeenCalledWith("/Users/j/Projects", "my-app");
  });

  it("clones a GitHub repo where you pick and opens it", async () => {
    const s = steps();
    const onOpenPath = welcome(s);
    fireEvent.click(screen.getByRole("button", { name: "Clone from GitHub" }));
    fireEvent.change(screen.getByLabelText("GitHub repo"), { target: { value: "jayjo0512/hyades-" } });
    fireEvent.click(screen.getByRole("button", { name: "Clone…" }));
    await vi.waitFor(() => expect(onOpenPath).toHaveBeenCalledWith("/Users/j/Projects/hyades-"));
  });

  it("does nothing when you cancel picking a folder", async () => {
    const s = steps(null);
    const onOpenPath = welcome(s);
    fireEvent.click(screen.getByRole("button", { name: "＋ New Tauri project" }));
    fireEvent.change(screen.getByLabelText("Name your app"), { target: { value: "my-app" } });
    fireEvent.click(screen.getByRole("button", { name: "Create…" }));
    await vi.waitFor(() => expect(s.pickFolder).toHaveBeenCalled());
    expect(s.create).not.toHaveBeenCalled();
    expect(onOpenPath).not.toHaveBeenCalled();
  });

  it("shows what went wrong and lets you try again", async () => {
    const s = steps();
    s.clone.mockRejectedValueOnce(new Error("There's already a folder called hyades- there."));
    welcome(s);
    fireEvent.click(screen.getByRole("button", { name: "Clone from GitHub" }));
    fireEvent.change(screen.getByLabelText("GitHub repo"), { target: { value: "jayjo0512/hyades-" } });
    fireEvent.click(screen.getByRole("button", { name: "Clone…" }));
    expect(await screen.findByText(/already a folder called hyades-/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clone…" })).toBeTruthy();
  });

  it("only allows plain app names", () => {
    expect(validName("my-app")).toBe(true);
    expect(validName("My App")).toBe(false);
    expect(validName("-app")).toBe(false);
    expect(validName("../evil")).toBe(false);
  });

  it("File → New Tauri Project opens the form", async () => {
    const steps = { pickFolder: vi.fn(), create: vi.fn(), clone: vi.fn() };
    const { rerender } = render(<StartProject kind="new" steps={steps} onOpen={vi.fn()} buttonStyle={{}}>New</StartProject>);
    expect(screen.queryByLabelText("Name your app")).toBeNull();
    rerender(<StartProject kind="new" steps={steps} onOpen={vi.fn()} buttonStyle={{}} openKey={1}>New</StartProject>);
    expect(await screen.findByLabelText("Name your app")).toBeTruthy();
  });
});
