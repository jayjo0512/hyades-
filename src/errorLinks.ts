/** A place in a file that an error points to. */
export type Location = { path: string; line: number; column: number };

const FILE = /(?:-->\s*)?((?:[A-Za-z]:)?(?:[\w.@-]+[\\/])*[\w.@-]+\.(?:rs|ts|tsx|mts|js|jsx|mjs|json|toml|css|scss|html|svelte|vue)):(\d+)(?::(\d+))?/;

/**
 * Finds "file:line:column" in a build output line, the way Rust
 * (" --> src/lib.rs:12:5") and TypeScript ("src/App.tsx:12:5") print it.
 */
export function findLocation(text: string): Location | null {
  const m = text.match(FILE);
  if (!m) return null;
  return { path: m[1], line: Number(m[2]), column: Number(m[3] ?? 1) };
}

/**
 * Where the file could be. Rust prints paths from src-tauri (that's where
 * cargo runs), the front end prints them from the project folder.
 */
export function candidatePaths(root: string, path: string): string[] {
  if (path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path)) return [path];
  const clean = path.replace(/^\.[\\/]/, "");
  return [`${root}/src-tauri/${clean}`, `${root}/${clean}`];
}
