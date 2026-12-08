/** Polymarket-style half-ring chance gauge. */
export default function PmGauge({ p, size }: { p: number; size: number }) {
  const r = 40, c = Math.PI * r, pct = Math.round(p * 100);
  const color = p >= 0.5 ? "var(--up)" : p >= 0.25 ? "var(--brass)" : "var(--down)";
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size * 0.62 }}>
      <svg viewBox="0 0 100 58" className="h-full w-full" aria-hidden>
        <path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke="var(--predict-tint)" strokeWidth="9" strokeLinecap="round" />
        <path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} />
      </svg>
      <span className="absolute inset-x-0 bottom-0 text-center leading-none">
        <span className="num block font-bold" style={{ fontSize: size * 0.2 }}>{pct}%</span>
        <span className="block text-muted" style={{ fontSize: Math.max(9, size * 0.1) }}>chance</span>
      </span>
    </span>
  );
}
