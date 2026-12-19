/**
 * FSE-lite: Hyades' setup questions and feature switches. Your answers on
 * first launch decide which features are on. Everything can be changed
 * later in Settings. Solo stays lean; team turns on the shared stuff.
 */

export type Mode = "solo" | "small" | "team";
export type Tracker = "github" | "plug" | "none";

export type Features = {
  /** A settings file in the repo, so everyone who clones gets the same Run/Build setup and plugs. */
  sharedSettings: boolean;
  /** Start work assigns the task to you; cards show whose task it is. */
  assignOnStart: boolean;
  /** A "Waiting on you" list of pull requests to review. */
  reviewQueue: boolean;
  /** Tidy code on save: rustfmt for Rust, Prettier for the rest. */
  formatOnSave: boolean;
  /** One switch to protect main and require a review before merging. */
  protectMain: boolean;
};

export type Settings = { version: 1; mode: Mode; tracker: Tracker; features: Features };

export const FEATURE_INFO: Record<keyof Features, { name: string; about: string; ready: boolean }> = {
  sharedSettings: { name: "Shared project settings", about: "Everyone who clones gets the same Run/Build setup and plugs.", ready: false },
  assignOnStart: { name: "Assign on Start work", about: "Start work puts your name on the task, and cards show whose task it is.", ready: false },
  reviewQueue: { name: "Waiting on you", about: "Pull requests waiting for your review, opened in the Changes view.", ready: false },
  formatOnSave: { name: "Tidy code on save", about: "rustfmt for Rust, Prettier for everything else.", ready: false },
  protectMain: { name: "Protect main", about: "One switch: nobody merges into main without a review.", ready: false },
};

/** What each answer turns on. */
export function featuresFor(mode: Mode): Features {
  const team = mode === "team";
  const few = mode === "small";
  return {
    sharedSettings: team || few,
    assignOnStart: team || few,
    reviewQueue: team || few,
    formatOnSave: team || few,
    protectMain: team,
  };
}

export function settingsFor(mode: Mode, tracker: Tracker = "github"): Settings {
  return { version: 1, mode, tracker, features: featuresFor(mode) };
}

const KEY = "hyades.settings";

/** Saved settings, or null on first launch (then the setup questions show). */
export function loadSettings(storage: Storage = localStorage): Settings | null {
  try {
    const s = JSON.parse(storage.getItem(KEY) ?? "null");
    if (s && s.version === 1 && ["solo", "small", "team"].includes(s.mode)) {
      return { ...settingsFor(s.mode, s.tracker), ...s, features: { ...featuresFor(s.mode), ...s.features } };
    }
  } catch {
    // Broken settings: ask the setup questions again.
  }
  return null;
}

export function saveSettings(s: Settings, storage: Storage = localStorage): void {
  try {
    storage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage blocked: settings just won't be remembered.
  }
}
