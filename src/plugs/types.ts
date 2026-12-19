/**
 * A "plug" connects the Tasks panel to a task tracker: GitHub Issues,
 * Jira, Linear, or your own. Every plug answers the same two questions,
 * so the panel works the same no matter which tracker is behind it.
 */

export type Task = {
  /** The tracker's number or key, e.g. "12" or "HYD-12". */
  id: string;
  title: string;
  /** Where to see it in the tracker, if it has a web page. */
  url?: string;
};

export type TaskPlug = {
  /** Shown in the plug picker, e.g. "GitHub Issues". */
  name: string;
  /** The open tasks to pick from. */
  listTasks: () => Promise<Task[]>;
};

/** A plug the app can offer, or why it can't for this project. */
export type PlugChoice = { id: string; name: string; plug: TaskPlug | null; reason?: string };

/** "Window opens too small!" #12 → "12-window-opens-too-small". */
export function branchForTask(task: Task): string {
  const words = task.title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .split("-")
    .slice(0, 6)
    .join("-");
  const id = task.id.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return [id, words].filter(Boolean).join("-").slice(0, 60).replace(/-+$/, "");
}
