import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/**
 * What Claude does through Hyades' MCP connector shows up in the window:
 * files it opens, files it saves, and Run or Build it presses.
 */
export type Remote = {
  onOpenFile: (cb: (path: string) => void) => () => void;
  onFileUpdated: (cb: (path: string) => void) => () => void;
  onRunStarted: (cb: (task: "dev" | "build") => void) => () => void;
};

function subscribe<T>(event: string, cb: (payload: T) => void): () => void {
  const off = listen<T>(event, (e) => cb(e.payload));
  return () => void off.then((stop) => stop());
}

export const appRemote: Remote = {
  onOpenFile: (cb) => subscribe("open-file-request", cb),
  onFileUpdated: (cb) => subscribe("file-updated", cb),
  onRunStarted: (cb) => subscribe("run-started", cb),
};

/** Tells the MCP connector which project is open (or none). */
export function shareOpenProject(root: string | null) {
  invoke("set_open_project", { root }).catch(() => {});
}
