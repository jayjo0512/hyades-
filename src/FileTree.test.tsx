import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FileTree } from "./FileTree";
import type { Entry } from "./projectApi";

const files: Record<string, Entry[]> = {
  "/p": [
    { name: "src", path: "/p/src", is_dir: true },
    { name: "package.json", path: "/p/package.json", is_dir: false },
  ],
  "/p/src": [{ name: "main.tsx", path: "/p/src/main.tsx", is_dir: false }],
};
const listDir = (dir: string) => Promise.resolve(files[dir] ?? []);

describe("FileTree", () => {
  it("shows the project's top folder", async () => {
    render(<FileTree root="/p" listDir={listDir} selectedPath={null} onOpenFile={vi.fn()} />);
    expect(await screen.findByRole("button", { name: /src/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "package.json" })).toBeTruthy();
  });

  it("opens a folder to show what's inside", async () => {
    render(<FileTree root="/p" listDir={listDir} selectedPath={null} onOpenFile={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: /src/ }));
    expect(await screen.findByRole("button", { name: "main.tsx" })).toBeTruthy();
  });

  it("opens a file when you click it", async () => {
    const onOpenFile = vi.fn();
    render(<FileTree root="/p" listDir={listDir} selectedPath={null} onOpenFile={onOpenFile} />);
    fireEvent.click(await screen.findByRole("button", { name: "package.json" }));
    expect(onOpenFile).toHaveBeenCalledWith("/p/package.json");
  });
});
