import { StarLogo } from "./StarLogo";

/** For now: just the Hyades name and logo, so we know the app opens. */
export default function App() {
  return (
    <main
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
      }}
    >
      <StarLogo />
      <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Hyades</h1>
      <p style={{ margin: 0, color: "var(--text-soft)", fontSize: 14 }}>
        A free workshop for building Tauri apps
      </p>
    </main>
  );
}
