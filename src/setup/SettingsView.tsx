import { AddTracker, type TrackerSteps } from "./AddTracker";
import { ConnectClaude, type ClaudeSteps } from "./ConnectClaude";
import { FEATURE_INFO, featuresFor, type Features, type Mode, type Settings, type Tracker } from "./settings";

type Props = { settings: Settings; onChange: (s: Settings) => void; onClose: () => void; claude?: ClaudeSteps; trackers?: TrackerSteps; onTrackersChanged?: () => void };

const MODE_NAMES: Record<Mode, string> = { solo: "Just me", small: "Me plus a few", team: "A team" };
const TRACKER_NAMES: Record<Tracker, string> = { github: "GitHub Issues", plug: "Another tracker (MCP plug)", none: "None (hide Tasks)" };

/** Settings: change the setup answers and flip each feature on or off. */
export function SettingsView({ settings, onChange, onClose, claude, trackers, onTrackersChanged }: Props) {
  const setMode = (mode: Mode) => onChange({ ...settings, mode, features: featuresFor(mode) });
  const flip = (key: keyof Features) => onChange({ ...settings, features: { ...settings.features, [key]: !settings.features[key] } });

  return (
    <div role="dialog" aria-modal="true" aria-label="Settings" style={{ position: "fixed", inset: 0, background: "rgba(5, 8, 18, 0.72)", display: "grid", placeItems: "center", zIndex: 40, padding: 24 }}>
      <div style={{ width: "min(560px, 100%)", maxHeight: "100%", overflowY: "auto", background: "var(--bg)", border: "1px solid var(--border-strong)", borderRadius: 14, padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Settings</h2>
          <button onClick={onClose} style={{ marginLeft: "auto", height: 34, padding: "0 14px", borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600 }}>
            Done
          </button>
        </div>

        {claude && <ConnectClaude steps={claude} />}

        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>
          Who's building with you?
          <select value={settings.mode} onChange={(e) => setMode(e.target.value as Mode)} style={selectStyle}>
            {(Object.keys(MODE_NAMES) as Mode[]).map((m) => (
              <option key={m} value={m}>{MODE_NAMES[m]}</option>
            ))}
          </select>
          <span style={{ fontWeight: 400, color: "var(--text-muted)", fontSize: 12 }}>Changing this resets the switches below to fit.</span>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>
          Where do your tasks live?
          <select value={settings.tracker} onChange={(e) => onChange({ ...settings, tracker: e.target.value as Tracker })} style={selectStyle}>
            {(Object.keys(TRACKER_NAMES) as Tracker[]).map((t) => (
              <option key={t} value={t}>{TRACKER_NAMES[t]}</option>
            ))}
          </select>
        </label>

        {trackers && (
          <AddTracker
            steps={trackers}
            onAdded={() => {
              if (settings.tracker !== "plug") onChange({ ...settings, tracker: "plug" });
              onTrackersChanged?.();
            }}
          />
        )}

        <fieldset style={{ border: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <legend style={{ fontWeight: 600, marginBottom: 8 }}>Team features</legend>
          {(Object.keys(FEATURE_INFO) as (keyof Features)[]).map((key) => {
            const info = FEATURE_INFO[key];
            return (
              <label key={key} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: 12, borderRadius: 10, background: "var(--raised)" }}>
                <input type="checkbox" role="switch" checked={settings.features[key]} onChange={() => flip(key)} style={{ marginTop: 3, width: 18, height: 18, accentColor: "#f2b544" }} />
                <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontWeight: 600 }}>
                    {info.name}
                    {!info.ready && <span style={{ marginLeft: 8, fontWeight: 400, fontSize: 11.5, color: "var(--gold)" }}>coming in the team round</span>}
                  </span>
                  <span style={{ color: "var(--text-muted)" }}>{info.about}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      </div>
    </div>
  );
}

const selectStyle: React.CSSProperties = { height: 38, borderRadius: 8, border: "1px solid var(--border-strong)", background: "var(--raised)", color: "var(--text)", padding: "0 10px", font: "inherit", fontWeight: 400 };
