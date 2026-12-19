import { useState } from "react";
import { StarLogo } from "../StarLogo";
import { settingsFor, type Mode, type Settings, type Tracker } from "./settings";

const MODES: { id: Mode; title: string; about: string }[] = [
  { id: "solo", title: "Just me", about: "Lean and simple. No team stuff." },
  { id: "small", title: "Me plus a few", about: "Shared settings, reviews and tidy code." },
  { id: "team", title: "A team", about: "Everything, including protecting main." },
];

const TRACKERS: { id: Tracker; title: string; about: string }[] = [
  { id: "github", title: "GitHub Issues", about: "Your repo's issues show up as tasks." },
  { id: "plug", title: "Another tracker", about: "Plug in Jira, Linear or your own through MCP." },
  { id: "none", title: "We don't use one", about: "Hide the Tasks panel." },
];

/** Hyades' first launch: two quick questions that set things up for you. */
export function FirstRun({ onDone }: { onDone: (s: Settings) => void }) {
  const [mode, setMode] = useState<Mode | null>(null);

  function pickMode(m: Mode) {
    if (m === "team") setMode(m);
    else onDone(settingsFor(m, "github"));
  }

  return (
    <main style={{ height: "100%", display: "grid", placeItems: "center", padding: 32 }}>
      <div style={{ width: "min(560px, 100%)", display: "flex", flexDirection: "column", gap: 22 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}>
          <StarLogo size={72} />
          <h1 style={{ margin: 0, fontSize: 28 }}>Welcome to Hyades</h1>
          <p style={{ margin: 0, color: "var(--text-soft)" }}>Two quick questions. You can change these anytime in Settings.</p>
        </div>

        {mode === null ? (
          <Question title="Who's building with you?" options={MODES} onPick={pickMode} />
        ) : (
          <>
            <Question title="Where do your team's tasks live?" options={TRACKERS} onPick={(t) => onDone(settingsFor(mode, t))} />
            <button onClick={() => setMode(null)} style={{ alignSelf: "center", border: "none", background: "transparent", color: "var(--text-muted)" }}>
              ← Back
            </button>
          </>
        )}
      </div>
    </main>
  );
}

function Question<T extends string>({ title, options, onPick }: { title: string; options: { id: T; title: string; about: string }[]; onPick: (id: T) => void }) {
  return (
    <section aria-label={title} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>
      {options.map((o) => (
        <button key={o.id} onClick={() => onPick(o.id)} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 3, padding: "14px 16px", borderRadius: 10, border: "1px solid var(--border-strong)", background: "var(--raised)", color: "var(--text)", textAlign: "left" }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>{o.title}</span>
          <span style={{ color: "var(--text-muted)" }}>{o.about}</span>
        </button>
      ))}
    </section>
  );
}
