import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Welcome } from "./Welcome";

/** A pretend Mac: installing a tool makes it show up on the next check. */
function fakeMac(start: { xcode: boolean; rust: boolean; node: boolean }) {
  const has = { ...start };
  return {
    has,
    checkTools: vi.fn(async () => ({ ...has, rust_analyzer: has.rust })),
    installTool: vi.fn(async (tool: "xcode" | "rust" | "node") => {
      has[tool] = true;
    }),
  };
}

describe("Set up my Mac", () => {
  it("names what's still needed on a brand-new Mac", async () => {
    const mac = fakeMac({ xcode: false, rust: false, node: false });
    render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={mac.checkTools} installTool={mac.installTool} />);
    expect(await screen.findByText(/Still needed: Apple's developer tools, Rust, Node/)).toBeTruthy();
  });

  it("installs every missing tool in order with one click", async () => {
    const mac = fakeMac({ xcode: false, rust: false, node: false });
    render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={mac.checkTools} installTool={mac.installTool} />);
    fireEvent.click(await screen.findByRole("button", { name: "Set up my Mac" }));
    expect(await screen.findByText(/Rust and Node found/)).toBeTruthy();
    expect(mac.installTool.mock.calls.map((c) => c[0])).toEqual(["xcode", "rust", "node"]);
  });

  it("only installs what's missing", async () => {
    const mac = fakeMac({ xcode: true, rust: true, node: false });
    render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={mac.checkTools} installTool={mac.installTool} />);
    fireEvent.click(await screen.findByRole("button", { name: "Set up my Mac" }));
    await screen.findByText(/Rust and Node found/);
    expect(mac.installTool.mock.calls.map((c) => c[0])).toEqual(["node"]);
  });

  it("says which tool didn't install and lets you try again", async () => {
    const mac = fakeMac({ xcode: true, rust: false, node: true });
    mac.installTool.mockRejectedValueOnce(new Error("no internet"));
    render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={mac.checkTools} installTool={mac.installTool} />);
    fireEvent.click(await screen.findByRole("button", { name: "Set up my Mac" }));
    expect(await screen.findByText(/Rust didn't install: no internet/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set up my Mac" })).toBeTruthy();
  });

  it("shows nothing to set up when everything is there", async () => {
    const mac = fakeMac({ xcode: true, rust: true, node: true });
    render(<Welcome recents={[]} onOpenFolder={vi.fn()} onOpenRecent={vi.fn()} checkTools={mac.checkTools} installTool={mac.installTool} />);
    await screen.findByText(/Rust and Node found/);
    expect(screen.queryByRole("button", { name: "Set up my Mac" })).toBeNull();
  });
});
