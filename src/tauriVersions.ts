/**
 * "Is this project's Tauri out of date?" Reads the project's own files for
 * the Tauri version it uses, asks crates.io and npm for the newest stable
 * one, and makes a friendly note when the project is a minor or major
 * version behind. Patch releases (2.9.1 → 2.9.2) don't get a note, so it
 * doesn't nag every week.
 */

/** The page with what changed in each Tauri release. */
export const UPGRADE_NOTES_URL = "https://github.com/tauri-apps/tauri/releases";

export type TauriVersions = { crate: string | null; npm: string | null };
export type TauriNote = { text: string; url: string };

type Read = (path: string) => Promise<string>;
const tryRead = (read: Read, path: string) => read(path).catch(() => null);

/** "^2.1.0" → "2.1.0", "2" → "2.0.0". Null if it isn't a plain version. */
export function cleanVersion(raw: string | null | undefined): string | null {
  const m = raw?.trim().match(/^[\^~=v ]*(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  return m ? `${m[1]}.${m[2] ?? 0}.${m[3] ?? 0}` : null;
}

/**
 * For a project that has no lock file yet. "2" or "^2.4" means "the newest 2.x",
 * so it can't be behind and there's nothing to say. Only a pinned version
 * ("=2.4.0" or "~2.4") tells us what it will really use.
 */
export function pinnedVersion(raw: string | null | undefined): string | null {
  return raw && /^\s*[=~]/.test(raw) ? cleanVersion(raw) : null;
}

/** The tauri crate's version: exact from Cargo.lock, else what Cargo.toml pins. */
export function crateVersion(cargoLock: string | null, cargoToml: string | null): string | null {
  const locked = cargoLock?.match(/\[\[package\]\]\s*name = "tauri"\s*version = "([^"]+)"/);
  if (locked) return cleanVersion(locked[1]);
  const asked = cargoToml?.match(/^\s*tauri\s*=\s*(?:"([^"]+)"|\{[^}]*?version\s*=\s*"([^"]+)")/m);
  return asked ? pinnedVersion(asked[1] ?? asked[2]) : null;
}

/** @tauri-apps/api's version: exact from package-lock.json, else what package.json pins. */
export function npmVersion(packageLock: string | null, packageJson: string | null): string | null {
  try {
    const lock = packageLock ? JSON.parse(packageLock) : null;
    const locked = lock?.packages?.["node_modules/@tauri-apps/api"]?.version;
    if (locked) return cleanVersion(locked);
  } catch {
    /* fall back to package.json */
  }
  try {
    const pkg = packageJson ? JSON.parse(packageJson) : null;
    return pinnedVersion(pkg?.dependencies?.["@tauri-apps/api"] ?? pkg?.devDependencies?.["@tauri-apps/api"]);
  } catch {
    return null;
  }
}

/** Reads the project's files for the Tauri versions it uses. */
export async function projectTauriVersions(root: string, read: Read): Promise<TauriVersions> {
  const [lock, toml, pkgLock, pkg] = await Promise.all([
    tryRead(read, `${root}/src-tauri/Cargo.lock`),
    tryRead(read, `${root}/src-tauri/Cargo.toml`),
    tryRead(read, `${root}/package-lock.json`),
    tryRead(read, `${root}/package.json`),
  ]);
  return { crate: crateVersion(lock, toml), npm: npmVersion(pkgLock, pkg) };
}

/** The newest stable Tauri on crates.io and npm. */
export async function latestTauriVersions(fetcher: typeof fetch = fetch): Promise<TauriVersions> {
  const get = (url: string) =>
    fetcher(url, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  const [crate, npm] = await Promise.all([get("https://crates.io/api/v1/crates/tauri"), get("https://registry.npmjs.org/@tauri-apps/api/latest")]);
  return { crate: cleanVersion(crate?.crate?.max_stable_version), npm: cleanVersion(npm?.version) };
}

const parts = (v: string) => v.split(".").map(Number);

/** True when `latest` is a newer minor or major version than `current`. */
export function isBehind(current: string, latest: string): boolean {
  const [cMaj, cMin] = parts(current);
  const [lMaj, lMin] = parts(latest);
  return lMaj > cMaj || (lMaj === cMaj && lMin > cMin);
}

const short = (v: string) => parts(v).slice(0, 2).join(".");

/** The note to show, or null when the project is up to date (or we couldn't tell). */
export function updateNote(project: TauriVersions, latest: TauriVersions): TauriNote | null {
  const behind = (["crate", "npm"] as const).filter((k) => project[k] && latest[k] && isBehind(project[k]!, latest[k]!));
  if (behind.length === 0) return null;
  const newest = latest[behind[0]]!;
  const uses = behind.map((k) => `${k === "crate" ? "tauri crate" : "@tauri-apps/api"} ${short(project[k]!)}`).join(", ");
  return { text: `Tauri ${short(newest)} is out (this project uses ${uses}). Want to update?`, url: UPGRADE_NOTES_URL };
}

/** Everything together: read the project, ask the registries, make the note. */
export async function checkTauriVersions(root: string, read: Read, fetcher: typeof fetch = fetch): Promise<TauriNote | null> {
  const project = await projectTauriVersions(root, read);
  if (!project.crate && !project.npm) return null; // not a Tauri project, or can't tell
  return updateNote(project, await latestTauriVersions(fetcher));
}
