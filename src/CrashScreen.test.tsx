import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CrashScreen } from "./CrashScreen";

function Breaks(): never {
  throw new Error("listDir is not a function");
}

describe("CrashScreen", () => {
  it("shows what broke instead of a blank window", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<CrashScreen><Breaks /></CrashScreen>);
    expect(screen.getByText("Hyades hit a snag")).toBeTruthy();
    expect(screen.getByText(/listDir is not a function/)).toBeTruthy();
  });

  it("goes back to the start when you click Back to start", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onRestart = vi.fn();
    render(<CrashScreen onRestart={onRestart}><Breaks /></CrashScreen>);
    fireEvent.click(screen.getByRole("button", { name: "Back to start" }));
    expect(onRestart).toHaveBeenCalled();
  });

  it("shows the screen normally when nothing breaks", () => {
    render(<CrashScreen><span>all good</span></CrashScreen>);
    expect(screen.getByText("all good")).toBeTruthy();
  });
});
