import { useEffect, useRef, useState } from "react";
import type { ToolCheck } from "./Welcome";

export type ToolName = "xcode" | "rust" | "node";

const STEPS: { tool: ToolName; label: string; waiting: string }[] = [
  { tool: "xcode", label: "Apple's developer tools", waiting: "Click Install in Apple's window. This one takes a while." },
  { tool: "rust", label: "Rust", waiting: "Installing Rust… a few minutes, no clicks needed." },
  { tool: "node", label: "Node", waiting: "Click through the Node installer window." },
];

const found = (t: ToolCheck, tool: ToolName) => (tool === "xcode" ? t.xcode !== false : t[tool]);

type Props = {
  tools: ToolCheck;
  checkTools: () => Promise<ToolCheck>;
  installTool: (tool: ToolName) => Promise<void>;
  onDone: (tools: ToolCheck) => void;
  /** How often to look again while an installer window is open. */
  pollMs?: number;
};

/** "Set up my Mac": installs whatever's missing, one tool at a time. */
export function SetupTools({ tools, checkTools, installTool, onDone, pollMs = 4000 }: Props) {
  const [current, setCurrent] = useState<ToolName | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => () => void (live.current = false), []);

  const missing = STEPS.filter((s) => !found(tools, s.tool));
  if (missing.length === 0) return null;

  async function waitFor(tool: ToolName): Promise<ToolCheck> {
    for (;;) {
      const now = await checkTools();
      if (found(now, tool) || !live.current) return now;
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }

  async function setUp() {
    setError(null);
    let latest = tools;
    for (const step of missing) {
      setCurrent(step.tool);
      try {
        await installTool(step.tool);
        latest = await waitFor(step.tool);
      } catch (e) {
        setError(`${step.label} didn't install: ${e instanceof Error ? e.message : e}`);
        setCurrent(null);
        return;
      }
    }
    setCurrent(null);
    onDone(latest);
  }

  const step = STEPS.find((s) => s.tool === current);

  return (
    <div role="group" aria-label="Set up my Mac" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span>
        <span style={{ color: "var(--star)" }}>●</span> Still needed: {missing.map((s) => s.label).join(", ")}
      </span>
      {step ? (
        <span style={{ color: "var(--gold)" }}>{step.waiting}</span>
      ) : (
        <button onClick={setUp} style={{ height: 34, borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600 }}>
          Set up my Mac
        </button>
      )}
      {error && <span style={{ color: "var(--star)" }}>{error}</span>}
    </div>
  );
}
