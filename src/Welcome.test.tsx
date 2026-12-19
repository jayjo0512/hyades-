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
});
