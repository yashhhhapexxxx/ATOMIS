"use client";

import { useEffect, useRef, useState } from "react";
import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import s from "./mechanics/mechanics.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;
const DURATION = 1.6;
const STAGGER = 0.09;

type Viz = "tiers" | "tug" | "decay" | "cap";
type Stat = { label: string; value: number; suffix?: string; detail: string; context: string; viz: Viz };

const STATS: Stat[] = [
  { label: "MARKET MAKERS NEEDED", value: 0, detail: "An LP pool takes the other side of every perp", context: "216 pools: $500k for the top 20 metros + US, $100k for every other market", viz: "tiers" },
  { label: "CONTRARIAN FEE", value: 0, suffix: "bps", detail: "Take the smaller side and trade free; the crowded side pays 5 bps", context: "The crowded side also pays a skew premium, up to ~11%/yr, to the pool", viz: "tug" },
  { label: "PREDICTION MARKETS QUOTED", value: 100, suffix: "%", detail: "pm-AMM quotes every print market from the first block", context: "Paradigm's pm-AMM: liquidity scales with √(time left), uniform LVR for LPs", viz: "decay" },
  { label: "OPEN-INTEREST CAP", value: 2, suffix: "×", detail: "Open interest can never exceed 2× the pool's capital", context: "Plus side caps, 7-day LP lockup and a 5% oracle pause", viz: "cap" },
];

function CountUp({ to, run, delay, reduce }: { to: number; run: boolean; delay: number; reduce: boolean }) {
  const [n, setN] = useState(reduce ? to : 0);
  useEffect(() => {
    if (!run || reduce) return;
    const c = animate(0, to, { duration: DURATION, delay, ease: EASE, onUpdate: (v) => setN(Math.round(v)) });
    return () => c.stop();
  }, [run, to, delay, reduce]);
  return (
    <span className={s.digits} aria-hidden="true">
      <span className={s.ghost}>{to}</span>
      <span>{reduce ? to : n}</span>
    </span>
  );
}

function Visual({ kind, run, delay, reduce }: { kind: Viz; run: boolean; delay: number; reduce: boolean }) {
  const on = run || reduce;
  const t = (extra = 0, dur = 0.9) => (reduce ? { duration: 0 } : { duration: dur, delay: delay + 0.3 + extra, ease: EASE });

  if (kind === "tiers") {
    const bars = Array.from({ length: 48 }, (_, i) => (i < 20 ? 44 : 12));
    return (
      <svg viewBox="0 0 240 54" preserveAspectRatio="none" aria-hidden="true">
        {bars.map((h, i) => (
          <motion.rect key={i} x={i * 5} width={3} rx={0.5} fill={i < 20 ? "var(--text)" : "#c3cac5"}
            initial={{ y: 54, height: 0 }} animate={on ? { y: 54 - h, height: h } : {}} transition={t(i * 0.012, 0.6)} />
        ))}
      </svg>
    );
  }

  if (kind === "tug") {
    return (
      <div style={{ position: "relative", height: 54 }} aria-hidden="true">
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, letterSpacing: ".12em", color: "var(--muted)" }}>
          <span>LONG 68% · 5 BPS</span><span>SHORT 32%</span>
        </div>
        <div style={{ position: "relative", height: 8, marginTop: 8, borderRadius: 999, background: "color-mix(in srgb, var(--up) 22%, white)", overflow: "hidden" }}>
          <motion.div style={{ position: "absolute", inset: 0, background: "var(--text)", transformOrigin: "left" }}
            initial={{ scaleX: 0.5 }} animate={on ? { scaleX: 0.68 } : {}}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 140, damping: 9, delay: delay + 0.3 }} />
        </div>
        <motion.span initial={{ opacity: 0 }} animate={on ? { opacity: 1 } : {}} transition={t(0.5, 0.4)}
          style={{ position: "absolute", right: 0, top: 30, fontSize: 10, fontWeight: 600, letterSpacing: ".1em", color: "var(--up)", border: "1px solid color-mix(in srgb, var(--up) 40%, white)", borderRadius: 999, padding: "1px 7px" }}>
          FEE 0
        </motion.span>
      </div>
    );
  }

  if (kind === "decay") {
    const pts = Array.from({ length: 41 }, (_, i) => {
      const x = (i / 40) * 236;
      const y = 50 - 44 * Math.sqrt(1 - i / 40);
      return [x, y] as const;
    });
    const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
    return (
      <svg viewBox="0 0 240 54" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" x2="240" y1="50" y2="50" stroke="var(--line)" />
        <motion.path d={d} fill="none" stroke="var(--text)" strokeWidth={1.5} vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }} animate={on ? { pathLength: 1 } : {}} transition={t(0, 1.4)} />
        <motion.circle cx={236} cy={50} r={3} fill="var(--accent)" initial={{ opacity: 0 }} animate={on ? { opacity: 1 } : {}} transition={t(1.3, 0.3)} />
      </svg>
    );
  }

  const fills = [0.35, 0.5, 0.62, 0.78, 0.7, 0.88, 0.94, 0.82, 0.97];
  return (
    <svg viewBox="0 0 240 54" preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" x2="240" y1="6" y2="6" stroke="var(--down)" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      {fills.map((f, i) => {
        const h = f * 48;
        return (
          <motion.rect key={i} x={i * 26 + 2} width={18} rx={1} fill={f > 0.9 ? "var(--gold)" : "#c3cac5"}
            initial={{ y: 54, height: 0 }} animate={on ? { y: 54 - h, height: h } : {}} transition={t(i * 0.05, 0.8)} />
        );
      })}
    </svg>
  );
}

export default function MechanicsBand() {
  const ref = useRef<HTMLDListElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const reduce = useReducedMotion() ?? false;

  return (
    <section className={s.section} aria-labelledby="mechanics-title">
      <div className={s.inner}>
        <div className={s.head}>
          <h2 id="mechanics-title" className={s.title}>No market makers. Always a price.</h2>
          <p className={s.desc}>
            CME&apos;s housing futures died waiting for committed market makers: open interest peaked at $109M in 2007 and faded
            (Shiller). Atomis doesn&apos;t need any. Pools quote every market, the pm-AMM prices every print, and the crowded side
            pays the other.
          </p>
        </div>
        <dl ref={ref} className={s.grid}>
          {STATS.map((st, i) => {
            const delay = i * STAGGER;
            return (
              <div key={st.label} className={s.stat} tabIndex={0}>
                <dt className={s.label}>{st.label}</dt>
                <dd className={s.value} style={{ margin: undefined }}>
                  <CountUp to={st.value} run={inView} delay={delay} reduce={reduce} />
                  {st.suffix && <span className={s.unit} aria-hidden="true">{st.suffix}</span>}
                  <span className={s.srOnly}>{`${st.value}${st.suffix ? ` ${st.suffix}` : ""}`}</span>
                </dd>
                <dd className={s.detail} style={{ margin: 0 }}>
                  <span className={s.main}>{st.detail}</span>
                  <span className={s.ctx}>{st.context}</span>
                </dd>
                <dd className={s.viz} style={{ margin: 0 }}>
                  <Visual kind={st.viz} run={inView} delay={delay} reduce={reduce} />
                </dd>
              </div>
            );
          })}
        </dl>
        <div
          className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-5 py-4"
          style={{ borderColor: "rgba(175,142,91,0.35)", background: "linear-gradient(70deg, rgba(228,185,133,0.12), rgba(173,183,232,0.10))" }}
        >
          <span className="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[1.4px]" style={{ background: "#af8e5b", color: "#fff" }}>
            Powered by
          </span>
          <span className="text-[15px] font-medium" style={{ color: "#2b2e36" }}>
            <strong>$PREDICT pm-AMM</strong>: every print market on Atomis is priced by PREDICT&apos;s pm-AMM, the AMM built for outcome tokens on Solana.
          </span>
        </div>
        <p className={s.foot}>
          FEES: 5 BPS TAKER, WAIVED FOR THE SMALLER SIDE · FUNDING PREMIUM κ = 0.02 PER 8H · pm-AMM: PARADIGM, NOV 2024 · CME HOUSING
          FUTURES: SHILLER 2008
        </p>
      </div>
    </section>
  );
}
