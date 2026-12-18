import { describe, expect, it } from "vitest";
import { languageFromPath } from "./language";

describe("languageFromPath", () => {
  it("colors Rust, TypeScript and JSON files", () => {
    expect(languageFromPath("/p/src-tauri/src/lib.rs")).toBe("rust");
    expect(languageFromPath("/p/src/App.tsx")).toBe("typescript");
    expect(languageFromPath("/p/tauri.conf.json")).toBe("json");
  });

  it("treats unknown files as plain text", () => {
    expect(languageFromPath("/p/LICENSE")).toBe("plaintext");
  });
});
