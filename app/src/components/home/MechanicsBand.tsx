"use client";
// H6 · Liquidity. Says plainly what the thing is (no market makers, always a price), then four picture
// cards, one per mechanism. Each card: a small live diagram, what it is, one line. Detail sits behind ⓘ.
import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import InfoDot from "../InfoDot";

const EASE = [0.32, 0.72, 0, 1] as const;

function Card({ i, show, reduce, title, line, info, children }: { i: number; show: boolean; reduce: boolean; title: string; line: string; info: React.ReactNode; children: React.ReactNode }) {
  return (
    <motion.li className="mk-card" initial={reduce ? false : { opacity: 0, y: 18 }} animate={show || reduce ? { opacity: 1, y: 0 } : {}} transition={{ duration: 0.7, ease: EASE, delay: i * 0.08 }}>
      <div className="mk-viz" aria-hidden="true">{children}</div>
      <h3 className="mk-title">{title} <InfoDot label={`More about: ${title}`} align={i > 1 ? "right" : "left"}>{info}</InfoDot></h3>
      <p className="mk-line">{line}</p>
    </motion.li>
  );
}

export default function MechanicsBand() {
  const ref = useRef<HTMLOListElement>(null);
  const show = useInView(ref, { once: true, amount: 0.25 });
  const reduce = useReducedMotion() ?? false;
  const on = show || reduce;
  const t = (d = 0, dur = 1) => (reduce ? { duration: 0 } : { duration: dur, ease: EASE, delay: 0.3 + d });

  const curve = Array.from({ length: 41 }, (_, k) => `${k ? "L" : "M"}${(k / 40 * 220 + 10).toFixed(1)} ${(96 - 80 * Math.sqrt(1 - k / 40)).toFixed(1)}`).join(" ");
  const oi = [0.42, 0.55, 0.66, 0.6, 0.78, 0.86, 0.72, 0.9];

  return (
    <section className="mk-section" aria-labelledby="mechanics-title">
      <div className="mk-inner">
        <div className="pcards-head" style={{ padding: 0, width: "auto" }}>
          <h2 id="mechanics-title" className="pcards-h2">Liquidity</h2>
          <p className="pcards-lead">
            No market makers needed. Every market always has a price.{" "}
            <InfoDot label="Why this matters">CME&apos;s housing futures died waiting for market makers: open interest peaked at <b>$109M in 2007</b> and faded (Shiller).</InfoDot>
          </p>
          <p className="pcards-sub">A shared pool takes the other side of every trade, so you can always get in or out.</p>
        </div>

        <ol ref={ref} className="mk-grid">
          <Card i={0} show={show} reduce={reduce} title="The pool is the counterparty" line="An LP pool takes the other side of every perp."
            info={<><b>216 pools</b>: $500k for the top 20 metros and the US, $100k for every other market.</>}>
            <svg viewBox="0 0 240 104">
              {[14, 38, 62, 86].map((y, k) => (
                <g key={y}>
                  <circle cx={16} cy={y} r={6} className={k % 2 ? "mk-short" : "mk-long"} />
                  <motion.path d={`M24 ${y} C 110 ${y}, 120 52, 186 52`} className="mk-wire" initial={reduce ? false : { pathLength: 0 }} animate={on ? { pathLength: 1 } : {}} transition={t(k * 0.1)} />
                </g>
              ))}
              <circle cx={206} cy={52} r={22} className="mk-pool" />
              <text x={206} y={56} textAnchor="middle" className="mk-pool-text">Pool</text>
            </svg>
          </Card>

          <Card i={1} show={show} reduce={reduce} title="The smaller side trades free" line="The crowded side pays 5 bps. The smaller side pays nothing."
            info={<>The crowded side also pays a <b>skew premium</b>, up to ~11%/yr, into the pool.</>}>
            <svg viewBox="0 0 240 104">
              <text x={10} y={30} className="mk-small">Long 68% · 5 bps</text>
              <text x={230} y={30} textAnchor="end" className="mk-small mk-free">Short 32% · free</text>
              <rect x={10} y={44} width={220} height={20} rx={10} className="mk-track" />
              <motion.rect x={10} y={44} height={20} rx={10} className="mk-crowded" initial={reduce ? false : { width: 110 }} animate={on ? { width: 150 } : {}}
                transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 10, delay: 0.4 }} />
              <motion.line y1={38} y2={70} className="mk-divider" initial={reduce ? false : { x1: 120, x2: 120 }} animate={on ? { x1: 160, x2: 160 } : {}}
                transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 10, delay: 0.4 }} />
            </svg>
          </Card>

          <Card i={2} show={show} reduce={reduce} title="Every print market has a price" line="An AMM quotes each prediction market from its first block."
            info={<>Priced by <b>$PREDICT&apos;s pm-AMM</b>, built for outcome tokens on Solana. Liquidity scales with √(time left), so LPs face even risk.</>}>
            <svg viewBox="0 0 240 104">
              <line x1={10} x2={230} y1={96} y2={96} className="mk-axis" />
              <motion.path d={curve} className="mk-curve" initial={reduce ? false : { pathLength: 0 }} animate={on ? { pathLength: 1 } : {}} transition={t(0, 1.4)} />
              <text x={10} y={12} className="mk-small">Liquidity</text>
              <text x={230} y={90} textAnchor="end" className="mk-small">Print</text>
            </svg>
          </Card>

          <Card i={3} show={show} reduce={reduce} title="Risk is capped" line="Open interest can never exceed 2× the pool."
            info={<>Plus <b>side caps</b>, a 7-day LP lockup and a 5% oracle pause.</>}>
            <svg viewBox="0 0 240 104">
              <line x1={10} x2={230} y1={14} y2={14} className="mk-cap" />
              <text x={230} y={10} textAnchor="end" className="mk-small mk-cap-text">2× pool</text>
              {oi.map((f, k) => (
                <motion.rect key={k} x={14 + k * 27} width={18} rx={3} className="mk-bar" initial={reduce ? false : { y: 96, height: 0 }}
                  animate={on ? { y: 96 - f * 80, height: f * 80 } : {}} transition={t(k * 0.05, 0.8)} />
              ))}
            </svg>
          </Card>
        </ol>
      </div>
    </section>
  );
}
