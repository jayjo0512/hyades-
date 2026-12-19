import { invoke } from "@tauri-apps/api/core";

/** One item in a folder, as the Rust side sends it. */
export type Entry = { name: string; path: string; is_dir: boolean };

/** Everything the workshop needs from the project folder. Swappable in tests. */
export type ProjectApi = {
  listDir: (dir: string) => Promise<Entry[]>;
  readFile: (path: string) => Promise<string>;
  writeFile: (path: string, contents: string) => Promise<void>;
};

/** The real thing: talks to the Rust side, locked to one project folder. */
export function projectApi(root: string): ProjectApi {
  return {
    listDir: (dir) => invoke("list_dir", { root, dir }),
    readFile: (path) => invoke("read_text_file", { root, path }),
    writeFile: (path, contents) => invoke("write_text_file", { root, path, contents }),
  };
}
