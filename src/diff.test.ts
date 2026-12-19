import { describe, expect, it } from "vitest";
import { parseDiff } from "./diff";

const diff = `diff --git a/a.txt b/a.txt
index 1111111..2222222 100644
--- a/a.txt
+++ b/a.txt
@@ -1,2 +1,2 @@
 one
-two
+three`;

describe("parseDiff", () => {
  it("marks added and removed lines with their line numbers", () => {
    expect(parseDiff(diff)).toEqual([
      { kind: "hunk", text: "Lines 1+" },
      { kind: "same", text: "one", oldLine: 1, newLine: 1 },
      { kind: "del", text: "two", oldLine: 2 },
      { kind: "add", text: "three", newLine: 2 },
    ]);
  });

  it("skips git's header lines", () => {
    expect(parseDiff(diff).some((l) => l.text.includes("index"))).toBe(false);
  });
});
