import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FirstRun } from "./FirstRun";
import { SettingsView } from "./SettingsView";
import { settingsFor } from "./settings";

describe("FirstRun", () => {
  it("finishes in one step for just me, with the team stuff off", () => {
    const onDone = vi.fn();
    render(<FirstRun onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: /Just me/ }));
    expect(onDone).toHaveBeenCalledWith(settingsFor("solo", "github"));
  });

  it("asks a team where its tasks live", () => {
    const onDone = vi.fn();
    render(<FirstRun onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: /A team/ }));
    expect(screen.getByRole("heading", { name: "Where do your team's tasks live?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Another tracker/ }));
    expect(onDone).toHaveBeenCalledWith(settingsFor("team", "plug"));
  });
});

describe("SettingsView", () => {
  it("flips a single feature on or off", () => {
    const onChange = vi.fn();
    render(<SettingsView settings={settingsFor("solo")} onChange={onChange} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("switch", { name: /Tidy code on save/ }));
    expect(onChange.mock.calls[0][0].features.formatOnSave).toBe(true);
  });

  it("resets the switches to fit when the answer changes", () => {
    const onChange = vi.fn();
    render(<SettingsView settings={settingsFor("solo")} onChange={onChange} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Who's building with you/), { target: { value: "team" } });
    expect(onChange.mock.calls[0][0]).toEqual(settingsFor("team", "github"));
  });
});
