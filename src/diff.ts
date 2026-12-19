/** One line of a diff, ready to color. */
export type DiffLine = { kind: "add" | "del" | "hunk" | "same"; text: string; oldLine?: number; newLine?: number };

/** Turns git's unified diff into lines: green added, red removed, with line numbers. */
export function parseDiff(diff: string): DiffLine[] {
  const out: DiffLine[] = [];
  let oldNo = 0;
  let newNo = 0;
  let inHunk = false;
  for (const raw of diff.split("\n")) {
    const hunk = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
    if (hunk) {
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[2]);
      inHunk = true;
      out.push({ kind: "hunk", text: `Lines ${newNo}+${hunk[3] ? " ·" + hunk[3] : ""}` });
    } else if (!inHunk) {
      continue; // the header: diff --git, index, ---, +++
    } else if (raw.startsWith("+")) {
      out.push({ kind: "add", text: raw.slice(1), newLine: newNo++ });
    } else if (raw.startsWith("-")) {
      out.push({ kind: "del", text: raw.slice(1), oldLine: oldNo++ });
    } else if (raw.startsWith(" ")) {
      out.push({ kind: "same", text: raw.slice(1), oldLine: oldNo++, newLine: newNo++ });
    }
  }
  return out;
}
