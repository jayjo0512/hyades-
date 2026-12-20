import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConnectClaude, type ClaudeStatus } from "./ConnectClaude";

function fakeClaude(start: ClaudeStatus) {
  let now = start;
  return {
    status: vi.fn(async () => now),
    connect: vi.fn(async () => {
      if (now === "no_claude") throw "Claude's app isn't on this Mac yet.";
      now = "connected";
    }),
    disconnect: vi.fn(async () => {
      now = "not_connected";
    }),
  };
}

describe("Connect to Claude", () => {
  it("hooks Hyades into Claude with one click", async () => {
    const claude = fakeClaude("not_connected");
    render(<ConnectClaude steps={claude} />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect to Claude" }));
    expect(await screen.findByText(/● connected/)).toBeTruthy();
    expect(screen.getByText(/Quit Claude and open it again/)).toBeTruthy();
  });

  it("offers Fix when Claude points at a moved copy of Hyades", async () => {
    const claude = fakeClaude("needs_fix");
    render(<ConnectClaude steps={claude} />);
    fireEvent.click(await screen.findByRole("button", { name: "Fix" }));
    expect(await screen.findByText(/● connected/)).toBeTruthy();
  });

  it("says where to get Claude when it isn't installed", async () => {
    const claude = fakeClaude("no_claude");
    render(<ConnectClaude steps={claude} />);
    expect(await screen.findByText(/claude.ai\/download/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Connect to Claude" }));
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("can disconnect", async () => {
    const claude = fakeClaude("connected");
    render(<ConnectClaude steps={claude} />);
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByRole("button", { name: "Connect to Claude" })).toBeTruthy();
  });
});
