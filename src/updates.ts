import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";

/** A newer Hyades on GitHub. */
export type AvailableUpdate = { version: string; install: () => Promise<void> };

type Release = { tag_name: string; html_url: string; draft?: boolean };

const parts = (v: string) => v.replace(/^v/, "").split(/[.-]/).slice(0, 3).map((n) => Number(n) || 0);

/** True when `latest` is a newer version than `current`. */
export function isNewer(latest: string, current: string): boolean {
  const [a, b] = [parts(latest), parts(current)];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/**
 * Looks at Hyades' published releases on GitHub. If one is newer than this
 * copy, "install" opens its download page. Null when up to date.
 */
export async function findUpdateFrom(current: string, fetcher: typeof fetch, open: (url: string) => Promise<void>): Promise<AvailableUpdate | null> {
  const res = await fetcher("https://api.github.com/repos/jayjo0512/hyades-/releases?per_page=10", { headers: { Accept: "application/vnd.github+json" } });
  if (!res.ok) return null;
  const newest = ((await res.json()) as Release[]).find((r) => !r.draft);
  if (!newest || !isNewer(newest.tag_name, current)) return null;
  return { version: newest.tag_name.replace(/^v/, ""), install: () => open(newest.html_url) };
}

export async function findUpdate(): Promise<AvailableUpdate | null> {
  return findUpdateFrom(await getVersion(), fetch, (url) => openUrl(url));
}
