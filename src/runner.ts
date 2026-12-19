import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type OutputLine = { line: string; error: boolean };

/** Run, Build and Stop for the open project. Swappable in tests. */
export type Runner = {
  run: () => Promise<void>;
  build: () => Promise<void>;
  stop: () => Promise<void>;
  /** Every line the app's build prints. Returns a function that stops listening. */
  onOutput: (cb: (line: OutputLine) => void) => () => void;
  /** When the run or build ends, with its exit code (null if it was stopped). */
  onExit: (cb: (code: number | null) => void) => () => void;
};

function subscribe<T>(event: string, cb: (payload: T) => void): () => void {
  const off = listen<T>(event, (e) => cb(e.payload));
  return () => void off.then((stop) => stop());
}

/** The real thing: runs the project's own `tauri dev` / `tauri build`. */
export function projectRunner(root: string): Runner {
  return {
    run: () => invoke("run_app", { root }),
    build: () => invoke("build_app", { root }),
    stop: () => invoke("stop_app"),
    onOutput: (cb) => subscribe<OutputLine>("run-output", cb),
    onExit: (cb) => subscribe<number | null>("run-exit", cb),
  };
}
