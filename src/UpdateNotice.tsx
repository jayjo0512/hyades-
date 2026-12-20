import { useEffect, useState } from "react";
import type { AvailableUpdate } from "./updates";

type Props = {
  /** Looks for a newer Hyades. Swappable in tests. */
  find: () => Promise<AvailableUpdate | null>;
};

/** A small card in the corner when a newer Hyades is out. */
export function UpdateNotice({ find }: Props) {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [hidden, setHidden] = useState(false);
  const [upToDate, setUpToDate] = useState(false);

  useEffect(() => {
    find().then(setUpdate, () => {}); // offline: say nothing
  }, [find]);

  // Hyades → Check for Updates…
  useEffect(() => {
    const check = () =>
      find().then(
        (u) => {
          setUpdate(u);
          setHidden(false);
          setUpToDate(!u);
          if (!u) setTimeout(() => setUpToDate(false), 4000);
        },
        () => {},
      );
    window.addEventListener("hyades:check-updates", check);
    return () => window.removeEventListener("hyades:check-updates", check);
  }, [find]);

  if (upToDate) {
    return (
      <div role="status" aria-label="Hyades update" style={{ position: "fixed", right: 16, bottom: 40, zIndex: 50, padding: "12px 14px", borderRadius: 10, background: "var(--raised)", border: "1px solid var(--border-strong)", fontSize: 13 }}>
        <span style={{ color: "var(--green)" }}>●</span> You have the newest Hyades.
      </div>
    );
  }
  if (!update || hidden) return null;

  return (
    <div role="status" aria-label="Hyades update" style={{ position: "fixed", right: 16, bottom: 40, zIndex: 50, width: 280, padding: 14, borderRadius: 10, background: "var(--raised)", border: "1px solid var(--border-strong)", boxShadow: "0 8px 24px rgba(0,0,0,0.35)", display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
      <strong style={{ fontWeight: 600 }}>Hyades {update.version} is out</strong>
      <span style={{ color: "var(--text-soft)", lineHeight: 1.45 }}>Download it and drag it into Applications to replace this one.</span>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => void update.install()} style={{ flex: 1, height: 34, borderRadius: 8, border: "none", background: "var(--gold)", color: "var(--bg)", fontWeight: 600 }}>
          Download
        </button>
        <button onClick={() => setHidden(true)} style={{ height: 34, padding: "0 12px", borderRadius: 8, border: "1px solid var(--border-strong)", background: "transparent", color: "var(--text)" }}>
          Later
        </button>
      </div>
    </div>
  );
}
