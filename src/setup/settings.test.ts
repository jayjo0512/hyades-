import { describe, expect, it } from "vitest";
import { featuresFor, loadSettings, saveSettings, settingsFor } from "./settings";

describe("FSE-lite settings", () => {
  it("keeps solo lean, with every team feature off", () => {
    expect(Object.values(featuresFor("solo")).every((on) => !on)).toBe(true);
  });

  it("turns team features on for a team, including protect main", () => {
    expect(featuresFor("team")).toEqual({ sharedSettings: true, assignOnStart: true, reviewQueue: true, formatOnSave: true, protectMain: true });
  });

  it("leaves protect main off for me plus a few", () => {
    expect(featuresFor("small").protectMain).toBe(false);
    expect(featuresFor("small").reviewQueue).toBe(true);
  });

  it("remembers answers between launches, switches included", () => {
    const s = settingsFor("team", "plug");
    s.features.formatOnSave = false;
    saveSettings(s, localStorage);
    expect(loadSettings(localStorage)).toEqual(s);
  });

  it("asks again on first launch or when saved settings are broken", () => {
    localStorage.clear();
    expect(loadSettings(localStorage)).toBeNull();
    localStorage.setItem("hyades.settings", "{oops");
    expect(loadSettings(localStorage)).toBeNull();
  });
});
