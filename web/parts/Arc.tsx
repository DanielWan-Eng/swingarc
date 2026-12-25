// The logo's circle, used as the progress ring: the swing is drawn as the work gets done.
export function Arc({ share, children }: { share: number; children?: React.ReactNode }) {
  const R = 88, C = 2 * Math.PI * R, p = Math.max(0.01, Math.min(1, share)), a = (p * 360 + 40) * Math.PI / 180, x = 100 + R * Math.sin(a), y = 100 - R * Math.cos(a);
  return (
    <div className="relative size-60" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 * p)}>
      <svg viewBox="0 0 200 200" className="size-full" aria-hidden="true">
        <circle cx="100" cy="100" r={R} fill="none" stroke="var(--muted)" strokeWidth="9" />
        <circle cx="100" cy="100" r={R} fill="none" stroke="var(--brand)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${C * p} ${C}`} transform="rotate(-50 100 100)" className="transition-[stroke-dasharray] duration-500" />
        <circle cx={x} cy={y} r="9" fill="var(--foreground)" className="transition-all duration-500" />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
