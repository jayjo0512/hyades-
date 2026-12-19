import { useEffect, useRef } from "react";

/** How long the opening animation runs before the menu shows. */
export const SPLASH_MS = 5000;
/** With Reduce Motion on, just a short fade. */
export const SPLASH_REDUCED_MS = 700;

// The five stars of the logo, where each one rolls in from, and when.
const STARS = [
  { cx: 44, cy: 22, r: 5, color: "var(--gold)", dx: 0, dy: -170, delay: 0.4 },
  { cx: 24, cy: 42, r: 3.6, color: "var(--gold)", dx: -190, dy: -40, delay: 0.75 },
  { cx: 64, cy: 38, r: 3.6, color: "var(--gold)", dx: 190, dy: -70, delay: 1.0 },
  { cx: 34, cy: 62, r: 3.2, color: "var(--gold)", dx: -140, dy: 160, delay: 1.25 },
  { cx: 58, cy: 60, r: 6, color: "var(--star)", dx: 170, dy: 150, delay: 1.5 },
];

const CSS = `
.hy-splash { position: fixed; inset: 0; z-index: 100; display: grid; place-items: center; background: var(--bg); animation: hy-out 0.5s ease-in 4.5s forwards; cursor: pointer; }
.hy-splash .hy-disk { transform-box: fill-box; transform-origin: center; animation: hy-disk 0.8s cubic-bezier(.2,.8,.2,1) 2.3s both; }
.hy-splash .hy-star { transform-box: fill-box; transform-origin: center; animation: hy-roll 1.3s cubic-bezier(.22,1.2,.36,1) var(--delay) both; }
.hy-splash .hy-glint { animation: hy-glint 0.6s ease-out calc(var(--delay) + 1.1s) both; }
.hy-splash .hy-lines { stroke-dasharray: 120; animation: hy-draw 0.9s ease-out 2.6s both; }
.hy-splash .hy-title { animation: hy-rise 0.8s ease-out 3.2s both; }
.hy-splash .hy-tag { animation: hy-rise 0.8s ease-out 3.5s both; }
@keyframes hy-roll { from { transform: translate(var(--dx), var(--dy)) rotate(-540deg); opacity: 0; } 15% { opacity: 1; } to { transform: none; opacity: 1; } }
@keyframes hy-glint { from { opacity: 1; } to { opacity: 0; } }
@keyframes hy-disk { from { transform: scale(0.4); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes hy-draw { from { stroke-dashoffset: 120; } to { stroke-dashoffset: 0; } }
@keyframes hy-rise { from { transform: translateY(10px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes hy-out { to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .hy-splash { animation: hy-out 0.4s ease-in 0.3s forwards; }
  .hy-splash * { animation: none !important; }
}
`;

function prefersReducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The opening animation: a navy screen, the five stars of the cluster roll
 * in to their spots, the lines join them, the name appears, then the menu.
 * About 5 seconds. Click or press any key to skip.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const done = useRef(false);
  const finish = useRef(() => {});
  finish.current = () => {
    if (!done.current) {
      done.current = true;
      onDone();
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => finish.current(), prefersReducedMotion() ? SPLASH_REDUCED_MS : SPLASH_MS);
    const skip = () => finish.current();
    window.addEventListener("keydown", skip);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", skip);
    };
  }, []);

  return (
    <div className="hy-splash" role="img" aria-label="Hyades is opening" onClick={() => finish.current()}>
      <style>{CSS}</style>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
        <svg width={220} height={220} viewBox="-10 -10 108 108" aria-hidden="true" style={{ overflow: "visible" }}>
          <circle className="hy-disk" cx="44" cy="44" r="42" fill="var(--panel)" />
          <path className="hy-lines" d="M44 22L24 42M44 22L64 38M24 42L34 62M64 38L58 60" stroke="var(--border-strong)" strokeWidth="1.5" fill="none" />
          {STARS.map((s, i) => (
            <g key={i} className="hy-star" style={{ "--dx": `${s.dx}px`, "--dy": `${s.dy}px`, "--delay": `${s.delay}s` } as React.CSSProperties}>
              <circle cx={s.cx} cy={s.cy} r={s.r} fill={s.color} />
              {/* A little glint across the star, so you can see it roll. */}
              <g className="hy-glint" stroke={s.color} strokeWidth="0.9" strokeLinecap="round" style={{ "--delay": `${s.delay}s` } as React.CSSProperties}>
                <line x1={s.cx - s.r * 2.2} y1={s.cy} x2={s.cx + s.r * 2.2} y2={s.cy} />
                <line x1={s.cx} y1={s.cy - s.r * 2.2} x2={s.cx} y2={s.cy + s.r * 2.2} />
              </g>
            </g>
          ))}
        </svg>
        <h1 className="hy-title" style={{ margin: 0, fontSize: 40, fontWeight: 600, letterSpacing: "0.01em" }}>Hyades</h1>
        <p className="hy-tag" style={{ margin: 0, color: "var(--text-soft)", fontSize: 15 }}>A free workshop for building Tauri apps</p>
      </div>
    </div>
  );
}
