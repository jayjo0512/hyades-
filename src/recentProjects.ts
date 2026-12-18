/** The list of recently opened project folders, newest first. */

export type Project = { name: string; path: string };

const KEY = "hyades.recentProjects";
const MAX = 8;

/** The folder's last part, e.g. "/Users/jay/Projects/demo" → "demo". */
export function projectFromPath(path: string): Project {
  const trimmed = path.replace(/[\\/]+$/, "");
  const name = trimmed.split(/[\\/]/).pop() || trimmed;
  return { name, path: trimmed };
}

/** Puts a project at the top, removes any older copy, keeps the newest 8. */
export function addRecent(list: Project[], project: Project): Project[] {
  return [project, ...list.filter((p) => p.path !== project.path)].slice(0, MAX);
}

export function loadRecents(storage: Storage = localStorage): Project[] {
  try {
    const parsed = JSON.parse(storage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecents(list: Project[], storage: Storage = localStorage): void {
  try {
    storage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: recents just won't be remembered.
  }
}
