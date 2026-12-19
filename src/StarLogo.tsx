/** The Hyades star cluster logo: four gold stars and Aldebaran, the bull's eye. */
export function StarLogo({ size = 88 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 88 88" role="img" aria-label="Hyades logo">
      <circle cx="44" cy="44" r="42" fill="var(--panel)" />
      <path
        d="M44 22L24 42M44 22L64 38M24 42L34 62M64 38L58 60"
        stroke="var(--border-strong)"
        strokeWidth="1.5"
      />
      <circle cx="44" cy="22" r="5" fill="var(--gold)" />
      <circle cx="24" cy="42" r="3.6" fill="var(--gold)" />
      <circle cx="64" cy="38" r="3.6" fill="var(--gold)" />
      <circle cx="34" cy="62" r="3.2" fill="var(--gold)" />
      <circle cx="58" cy="60" r="6" fill="var(--star)" />
    </svg>
  );
}
