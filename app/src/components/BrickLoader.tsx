// Loading state: three iso bricks stack up one by one, hold, then lift off and start again.
// Line-art bricks in the page's own colours; no words, it simply runs until the next screen is ready.
// Studied from a brick-assembly loader reference; pure SVG + CSS keyframes (compositor-only).
function Brick({ y, i }: { y: number; i: number }) {
  const studs = [[60, 17], [90, 34], [30, 34], [60, 51]];
  return (
    <g className={`brick brick-${i}`} transform={`translate(0 ${y})`}>
      <g>
        <path className="b-left" d="M0 34 L60 68 L60 92 L0 58 Z" />
        <path className="b-right" d="M60 68 L120 34 L120 58 L60 92 Z" />
        <path className="b-top" d="M60 0 L120 34 L60 68 L0 34 Z" />
        {studs.map(([cx, cy]) => (
          <g key={`${cx}-${cy}`}>
            <path className="b-stud-side" d={`M${cx - 11} ${cy - 5} V${cy} A11 6.3 0 0 0 ${cx + 11} ${cy} V${cy - 5}`} />
            <ellipse className="b-top" cx={cx} cy={cy - 5} rx={11} ry={6.3} />
          </g>
        ))}
      </g>
    </g>
  );
}

export default function BrickLoader({ label = "Loading" }: { label?: string }) {
  return (
    <div className="brick-loader" role="status" aria-live="polite">
      <svg viewBox="-4 -44 128 190" width="88" height="131" aria-hidden="true">
        <Brick y={48} i={0} />
        <Brick y={24} i={1} />
        <Brick y={0} i={2} />
      </svg>
      <span className="sr-only">{label}</span>
    </div>
  );
}
