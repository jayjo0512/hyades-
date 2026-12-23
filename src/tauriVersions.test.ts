import { describe, expect, it } from "vitest";
import { checkTauriVersions, cleanVersion, crateVersion, isBehind, npmVersion, updateNote } from "./tauriVersions";

describe("Tauri version check", () => {
  it("cleans up version ranges", () => {
    expect(cleanVersion("^2.1.0")).toBe("2.1.0");
    expect(cleanVersion("2")).toBe("2.0.0");
    expect(cleanVersion("~2.3")).toBe("2.3.0");
    expect(cleanVersion("latest")).toBeNull();
  });

  it("reads the tauri crate from Cargo.lock, or a pinned Cargo.toml when there's no lock", () => {
    const lock = '[[package]]\nname = "tauri"\nversion = "2.8.4"\nsource = "registry"\n';
    expect(crateVersion(lock, null)).toBe("2.8.4");
    expect(crateVersion(null, '[dependencies]\ntauri = { version = "~2.5", features = [] }\n')).toBe("2.5.0");
    expect(crateVersion(null, '[dependencies]\ntauri = "=2.4.1"\ntauri-build = "2"\n')).toBe("2.4.1");
    expect(crateVersion(null, '[dependencies]\ntauri-plugin-opener = "2"\n')).toBeNull();
  });

  it("reads @tauri-apps/api from package-lock.json, or a pinned package.json when there's no lock", () => {
    const lock = JSON.stringify({ packages: { "node_modules/@tauri-apps/api": { version: "2.7.0" } } });
    expect(npmVersion(lock, null)).toBe("2.7.0");
    expect(npmVersion(null, JSON.stringify({ dependencies: { "@tauri-apps/api": "~2.4.1" } }))).toBe("2.4.1");
    expect(npmVersion("not json", "also not json")).toBeNull();
  });

  it("only counts minor and major versions as behind, not patches", () => {
    expect(isBehind("2.8.4", "2.13.1")).toBe(true);
    expect(isBehind("2.13.0", "2.13.1")).toBe(false);
    expect(isBehind("1.6.0", "2.0.0")).toBe(true);
    expect(isBehind("2.13.1", "2.13.1")).toBe(false);
  });

  it("makes a friendly note when the project is behind", () => {
    const note = updateNote({ crate: "2.8.4", npm: "2.13.0" }, { crate: "2.13.1", npm: "2.13.0" });
    expect(note?.text).toBe("Tauri 2.13 is out (this project uses tauri crate 2.8). Want to update?");
    expect(note?.url).toContain("github.com/tauri-apps/tauri/releases");
  });

  it("says nothing when the project is up to date or the registries can't be reached", () => {
    expect(updateNote({ crate: "2.13.1", npm: "2.13.0" }, { crate: "2.13.1", npm: "2.13.0" })).toBeNull();
    expect(updateNote({ crate: "2.8.4", npm: null }, { crate: null, npm: null })).toBeNull();
  });

  it("checks a whole project against crates.io and npm", async () => {
    const files: Record<string, string> = {
      "/p/src-tauri/Cargo.toml": '[dependencies]\ntauri = { version = "~2.2" }\n',
      "/p/package.json": JSON.stringify({ dependencies: { "@tauri-apps/api": "~2.2.0" } }),
    };
    const read = async (path: string) => {
      if (path in files) return files[path];
      throw new Error("missing");
    };
    const fake = (async (url: string) =>
      new Response(JSON.stringify(url.includes("crates.io") ? { crate: { max_stable_version: "2.13.1" } } : { version: "2.13.0" }))) as unknown as typeof fetch;
    const note = await checkTauriVersions("/p", read, fake);
    expect(note?.text).toBe("Tauri 2.13 is out (this project uses tauri crate 2.2, @tauri-apps/api 2.2). Want to update?");
  });

  it("says nothing about a brand-new project that hasn't been run yet", async () => {
    const files: Record<string, string> = {
      "/p/src-tauri/Cargo.toml": '[dependencies]\ntauri = { version = "2", features = [] }\n',
      "/p/package.json": JSON.stringify({ dependencies: { "@tauri-apps/api": "^2" } }),
    };
    const read = async (path: string) => files[path] ?? Promise.reject(new Error("missing"));
    const fake = (async (url: string) =>
      new Response(JSON.stringify(url.includes("crates.io") ? { crate: { max_stable_version: "2.13.1" } } : { version: "2.13.0" }))) as unknown as typeof fetch;
    expect(await checkTauriVersions("/p", read, fake)).toBeNull();
  });

  it("stays quiet for folders that aren't Tauri projects", async () => {
    const read = async () => {
      throw new Error("missing");
    };
    expect(await checkTauriVersions("/p", read, (async () => new Response("{}")) as unknown as typeof fetch)).toBeNull();
  });
});
