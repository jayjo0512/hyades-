import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Welcome } from "./Welcome";

const found = () => Promise.resolve({ rust: true, node: true });

describe("Welcome", () => {
  it("opens a recent project when you click it", () => {
    const onOpenRecent = vi.fn();
    const demo = { name: "demo", path: "/p/demo" };
    render(<Welcome recents={[demo]} onOpenFolder={vi.fn()} onOpenRecent={onOpenRecent} checkTools={found} />);
    fireEvent.click(screen.getByRole("button", { name: /demo/ }));
    expect(onOpenRecent).toHaveBeenCalledWith(demo);
  });

  it("asks for a folder when you click Open a folder", () => {
    const onOpenFolder = vi.fn();
    render(<Welcome recents={[]} onOpenFolder={onOpenFolder} onOpenRecent={vi.fn()} checkTools={found} />);
    fireEvent.click(screen.getByRole("button", { name: "Open a folder" }));
    expect(onOpenFolder).toHaveBeenCalled();
  });

  it("says when Rust and Node are found", async () => {
    render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={found} />);
    expect(await screen.findByText(/Rust and Node found/)).toBeTruthy();
  });

  it("names the tools that are missing", async () => {
    const noRust = () => Promise.resolve({ rust: false, node: true });
    render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={noRust} />);
    expect(await screen.findByText(/Not found: Rust/)).toBeTruthy();
  });

  it("says the Mac is all set when Set Up My Mac is picked and nothing is missing", async () => {
    const { rerender } = render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={found} />);
    await screen.findByText(/Rust and Node found/);
    expect(screen.queryByText(/This Mac is all set/)).toBeNull();
    rerender(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={found} recheckKey={1} />);
    expect(await screen.findByText(/This Mac is all set/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText(/This Mac is all set/)).toBeNull();
  });

  it("offers to install when Set Up My Mac is picked and Rust is missing", async () => {
    const noRust = () => Promise.resolve({ rust: false, node: true });
    render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={noRust} installTool={vi.fn()} recheckKey={1} />);
    expect(await screen.findByRole("button", { name: "Set up my Mac" })).toBeTruthy();
    expect(screen.queryByText(/This Mac is all set/)).toBeNull();
  });
});
