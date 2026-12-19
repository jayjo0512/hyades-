import { describe, expect, it } from "vitest";
import { candidatePaths, findLocation } from "./errorLinks";

describe("findLocation", () => {
  it("finds where a Rust error points", () => {
    expect(findLocation("  --> src/lib.rs:12:5")).toEqual({ path: "src/lib.rs", line: 12, column: 5 });
  });

  it("finds where a TypeScript error points", () => {
    expect(findLocation("src/App.tsx:40:13 - error TS2322: Type 'string' is not assignable")).toEqual({
      path: "src/App.tsx",
      line: 40,
      column: 13,
    });
  });

  it("ignores lines that don't point anywhere", () => {
    expect(findLocation("   Compiling hyades-demo v0.1.0")).toBeNull();
    expect(findLocation("Finished dev profile in 4.2s")).toBeNull();
  });
});

describe("candidatePaths", () => {
  it("looks in src-tauri first, then the project folder", () => {
    expect(candidatePaths("/p", "src/lib.rs")).toEqual(["/p/src-tauri/src/lib.rs", "/p/src/lib.rs"]);
  });

  it("uses full paths as they are", () => {
    expect(candidatePaths("/p", "/Users/jay/p/src/main.ts")).toEqual(["/Users/jay/p/src/main.ts"]);
  });
});
