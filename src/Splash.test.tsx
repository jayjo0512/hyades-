import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Splash, SPLASH_MS, SPLASH_REDUCED_MS } from "./Splash";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Splash", () => {
  it("plays for 5 seconds, then shows the menu", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<Splash onDone={onDone} />);
    act(() => vi.advanceTimersByTime(SPLASH_MS - 1));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(SPLASH_MS).toBe(5000);
  });

  it("skips straight to the menu on a click or key press", () => {
    const onDone = vi.fn();
    render(<Splash onDone={onDone} />);
    fireEvent.click(screen.getByRole("img", { name: "Hyades is opening" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("keeps it short when Reduce Motion is on", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
    const onDone = vi.fn();
    render(<Splash onDone={onDone} />);
    act(() => vi.advanceTimersByTime(SPLASH_REDUCED_MS));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
