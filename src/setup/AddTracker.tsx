import { useEffect, useState } from "react";

export type TaskMapping = {
  list: string;
  id: string;
  title: string;
  id_prefix: string;
  id_width: number;
  skip_field: string;
  skip_values: string[];
};

export type Candidate = { name: string; command_line: string; added: boolean };

export type Scout = {
  tools: string[];
  tool: string | null;
  fields: string[];
  mapping: TaskMapping | null;
  sample: Record<string, string>[];
  total: number;
  problem: string | null;
};

export type TrackerSteps = {
  /** Trackers already in the Tasks panel. */
  added: () => Promise<{ id: string; name: string }[]>;
  /** Connectors Claude's app has on this Mac. */
  candidates: () => Promise<Candidate[]>;
  scout: (name: string, tool?: string) => Promise<Scout>;
  add: (name: string, tool: string, tasks: TaskMapping) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

/** The tasks a mapping would show, worked out from the sample rows. */
export function previewTasks(sample: Record<string, string>[], m: TaskMapping): { id: string; title: string }[] {
  return sample
    .filter((row) => !m.skip_field || !m.skip_values.includes(row[m.skip_field]))
    .filter((row) => row[m.id] !== undefined && row[m.title] !== undefined)
    .map((row) => ({ id: m.id_prefix + row[m.id], title: row[m.title] }));
}

type Stage = { kind: "list" } | { kind: "pick"; candidates: Candidate[] } | { kind: "looking"; name: string } | { kind: "check"; name: string; scout: Scout; mapping: TaskMapping };

/** Settings → Trackers: plug a tracker into the Tasks panel with a few clicks. */
export function AddTracker({ steps, onAdded }: { steps: TrackerSteps; onAdded: () => void }) {
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);
  const [stage, setStage] = useState<Stage>({ kind: "list" });
  const [note, setNote] = useState<string | null>(null);

  const refresh = () => steps.added().then(setAdded, () => setAdded([]));
  useEffect(() => void refresh(), [steps]);

  async function start() {
    setNote(null);
    try {
      setStage({ kind: "pick", candidates: await steps.candidates() });
    } catch (e) {
      setNote(String(e));
    }
  }

  async function look(name: string, tool?: string) {
    setNote(null);
    setStage({ kind: "looking", name });
    try {
      const scout = await steps.scout(name, tool);
      const mapping = scout.mapping ?? { list: "", id: "", title: "", id_prefix: "", id_width: 0, skip_field: "", skip_values: [] };
      setStage({ kind: "check", name, scout, mapping });
    } catch (e) {
      setNote(String(e));
      setStage({ kind: "list" });
    }
  }

  async function save(name: string, tool: string, mapping: TaskMapping) {
    try {
      await steps.add(name, tool, mapping);
      setStage({ kind: "list" });
      setNote(`${name} is plugged in. Its tasks show up in the Tasks panel.`);
      await refresh();
      onAdded();
    } catch (e) {
      setNote(String(e));
    }
  }

  async function remove(id: string, name: string) {
    await steps.remove(id).catch((e) => setNote(String(e)));
    setNote(`${name} unplugged.`);
    await refresh();
    onAdded();
  }

  return (
    <section aria-label="Trackers" style={box}>
      <span style={{ fontWeight: 600 }}>Trackers</span>
      {added.length === 0 && stage.kind === "list" && <span style={muted}>GitHub Issues works out of the box. Plug in any other tracker Claude can reach.</span>}
      {added.map((p) => (
        <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ color: "var(--green)" }}>●</span> {p.name}
          <button onClick={() => remove(p.id, p.name)} style={{ ...plain, marginLeft: "auto", height: 28 }}>Unplug</button>
        </div>
      ))}

      {stage.kind === "list" && <button onClick={start} style={{ ...gold, alignSelf: "flex-start" }}>Add a tracker</button>}

      {stage.kind === "pick" && (
        <>
          {stage.candidates.length === 0 ? (
            <span style={muted}>Claude's app doesn't have any connectors on this Mac yet. Add your tracker's connector to Claude first, then come back.</span>
          ) : (
            <>
              <span style={muted}>Pick one. Hyades will run its connector to read the tasks (nothing gets changed):</span>
              {stage.candidates.map((c) => (
                <button key={c.name} onClick={() => look(c.name)} style={row}>
                  <span style={{ fontWeight: 600, color: "var(--text)" }}>{c.name}{c.added && " · already plugged in"}</span>
                  <span style={{ ...muted, fontFamily: "var(--font-code)", fontSize: 11.5 }}>{c.command_line}</span>
                </button>
              ))}
            </>
          )}
          <button onClick={() => setStage({ kind: "list" })} style={{ ...plain, alignSelf: "flex-start" }}>Cancel</button>
        </>
      )}

      {stage.kind === "looking" && <span style={{ color: "var(--gold)" }}>Looking inside {stage.name}…</span>}

      {stage.kind === "check" && <Check stage={stage} onLook={look} onChange={(mapping) => setStage({ ...stage, mapping })} onSave={save} onCancel={() => setStage({ kind: "list" })} />}

      {note && <span role="status" style={{ color: "var(--gold)" }}>{note}</span>}
    </section>
  );
}

function Check({ stage, onLook, onChange, onSave, onCancel }: {
  stage: Extract<Stage, { kind: "check" }>;
  onLook: (name: string, tool?: string) => void;
  onChange: (m: TaskMapping) => void;
  onSave: (name: string, tool: string, m: TaskMapping) => void;
  onCancel: () => void;
}) {
  const { name, scout, mapping } = stage;
  const preview = previewTasks(scout.sample, mapping);
  const ready = scout.tool && mapping.id && mapping.title && preview.length > 0;
  const pickField = (label: string, key: "id" | "title") => (
    <label style={labelStyle}>
      {label}
      <select aria-label={label} value={mapping[key]} onChange={(e) => onChange({ ...mapping, [key]: e.target.value })} style={select}>
        <option value="">Pick one</option>
        {scout.fields.map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
    </label>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {scout.tools.length > 0 && (
        <label style={labelStyle}>
          Tasks come from
          <select aria-label="Tasks come from" value={scout.tool ?? ""} onChange={(e) => onLook(name, e.target.value)} style={select}>
            {scout.tools.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      )}
      {scout.problem && <span style={{ color: "var(--star)" }}>{scout.problem}</span>}
      {scout.fields.length > 0 && (
        <div style={{ display: "flex", gap: 10 }}>
          {pickField("Number", "id")}
          {pickField("Title", "title")}
          <label style={labelStyle}>
            Number starts with
            <input aria-label="Number starts with" value={mapping.id_prefix} placeholder="e.g. CRN-" onChange={(e) => onChange({ ...mapping, id_prefix: e.target.value })} style={select} />
          </label>
        </div>
      )}
      {mapping.skip_field && <span style={muted}>Leaving out tasks where {mapping.skip_field} is {mapping.skip_values.join(" or ")}.</span>}
      {preview.length > 0 && (
        <div aria-label="Preview" style={{ display: "flex", flexDirection: "column", gap: 2, padding: 10, borderRadius: 8, background: "var(--bg)", fontSize: 12.5 }}>
          {preview.slice(0, 5).map((t) => (
            <span key={t.id}><span style={{ color: "var(--gold)" }}>{t.id}</span> {t.title}</span>
          ))}
          {preview.length > 5 && <span style={muted}>…and {preview.length - 5} more</span>}
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => scout.tool && onSave(name, scout.tool, mapping)} disabled={!ready} style={{ ...gold, opacity: ready ? 1 : 0.55 }}>Add {name}</button>
        <button onClick={onCancel} style={plain}>Cancel</button>
      </div>
    </div>
  );
}

const box: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 8, padding: 14, borderRadius: 10, background: "var(--raised)" };
const muted: React.CSSProperties = { color: "var(--text-muted)" };
const gold: React.CSSProperties = { height: 34, padding: "0 14px", borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600 };
const plain: React.CSSProperties = { height: 34, padding: "0 14px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" };
const row: React.CSSProperties = { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, padding: 10, borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg)", textAlign: "left" };
const labelStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--text-soft)", flex: 1 };
const select: React.CSSProperties = { height: 32, borderRadius: 8, border: "1px solid var(--border-strong)", background: "var(--bg)", color: "var(--text)", padding: "0 8px", font: "inherit" };
