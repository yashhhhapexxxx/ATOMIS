"use client";

import { useEffect, useRef, useState } from "react";
import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import s from "./engine/engine.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;
const GOLD = "var(--brass)";

function RentStrip() {
  return (
    <svg viewBox="0 0 240 64" aria-hidden="true">
      <rect x="20" y="20" width="62" height="24" rx="12" fill="rgba(255,255,255,.06)" stroke={GOLD} />
      <text x="51" y="36" textAnchor="middle" fontSize="10" fill="var(--brass-on-dark)" letterSpacing="1.4">SHORT</text>
      <rect x="158" y="20" width="62" height="24" rx="12" fill={GOLD} />
      <text x="189" y="36" textAnchor="middle" fontSize="10" fill="var(--dark)" letterSpacing="1.4" fontWeight="600">LONG</text>
      <line x1="88" y1="32" x2="150" y2="32" stroke="var(--brass-on-dark)" className={s.flow} />
      <path d="M146 28l6 4-6 4" fill="none" stroke="var(--brass-on-dark)" />
      <text x="119" y="24" textAnchor="middle" fontSize="9" fill="var(--brass-on-dark)">+ rent</text>
    </svg>
  );
}

function SkewStrip() {
  return (
    <svg viewBox="0 0 240 64" aria-hidden="true">
      <text x="24" y="22" fontSize="9" fill="var(--brass-on-dark)" letterSpacing="1.2">CROWDED 70% · PAYS</text>
      <text x="216" y="22" textAnchor="end" fontSize="9" fill="var(--text-2)" letterSpacing="1.2">FEE 0</text>
      <rect x="24" y="30" width="192" height="8" rx="4" fill="rgba(255,255,255,.1)" />
      <rect x="24" y="30" width="134" height="8" rx="4" fill={GOLD} />
      <line x1="158" y1="26" x2="158" y2="42" stroke="#fff" strokeOpacity=".7" />
    </svg>
  );
}

function HexStrip() {
  const hex = (cx: number, cy: number, r = 11) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
  const nodes: [number, number][] = [[90, 32], [110, 20], [130, 32], [110, 44], [150, 20], [150, 44]];
  return (
    <svg viewBox="0 0 240 64" aria-hidden="true">
      {nodes.map(([x, y], i) => (
        <polygon key={i} points={hex(x, y)} fill={i === 2 ? GOLD : "rgba(255,255,255,.05)"} stroke={GOLD} strokeOpacity={0.8} />
      ))}
      <text x="30" y="36" fontSize="9" fill="var(--brass-on-dark)" letterSpacing="1.2">YES</text>
      <text x="190" y="36" fontSize="9" fill="var(--text-2)" letterSpacing="1.2">NO</text>
    </svg>
  );
}

const ENGINES = [
  { n: "01", title: "Rent carry", Strip: RentStrip, cap: "Funding pays longs the city's rent yield minus the cash rate · Miami +2.85%/yr net" },
  { n: "02", title: "Contrarian premium", Strip: SkewStrip, cap: "Crowded side pays up to ~11%/yr · smaller side trades fee-free" },
  { n: "03", title: "Print markets (pm-AMM)", Strip: HexStrip, cap: "2 prediction markets per city on every data release · 416 per cycle" },
];

function Count({ run, reduce }: { run: boolean; reduce: boolean }) {
  const [v, setV] = useState(reduce ? 7.7 : 0);
  useEffect(() => {
    if (!run || reduce) return;
    const c = animate(0, 7.7, { duration: 1.6, delay: 0.9, ease: EASE, onUpdate: setV });
    return () => c.stop();
  }, [run, reduce]);
  return <span aria-hidden="true">+{(reduce ? 7.7 : v).toFixed(1)}%/yr</span>;
}

export default function EngineDiagram() {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, margin: "-15% 0px" });
  const reduce = !!useReducedMotion();
  const on = inView || reduce;
  const t = (d = 0) => (reduce ? { duration: 0 } : { duration: 0.8, delay: d, ease: EASE });

  return (
    <section ref={ref} className={s.section} aria-labelledby="engine-h">
      <div className={s.inner}>
        <span className={s.pill}>Inside the engine</span>
        <div className={s.head}>
          <h2 id="engine-h" className={s.h2}>
            Three engines,<br /><span className={s.grey}>one</span> rent-paying market
          </h2>
          <p className={s.side}>Three on-chain mechanisms turn slow housing data into yield and liquidity</p>
        </div>

        <div className={s.grid}>
          <ol className={s.engines} style={{ listStyle: "none", margin: 0 }}>
            {ENGINES.map(({ n, title, Strip, cap }, i) => (
              <motion.li key={n} className={s.engine} initial={reduce ? false : { opacity: 0, y: 24 }}
                animate={on ? { opacity: 1, y: 0 } : {}} transition={t(i * 0.12)}>
                <span className={s.tag}>ENGINE {n}</span>
                <h3 className={s.etitle}>{title}</h3>
                <div className={s.strip}><Strip /></div>
                <p className={s.cap}>{cap}</p>
              </motion.li>
            ))}
          </ol>

          <svg className={s.connect} viewBox="0 0 140 420" preserveAspectRatio="none" aria-hidden="true">
            <g className={s.desk} fill="none" stroke={GOLD} strokeOpacity=".7" strokeWidth="1.5">
              {[70, 210, 350].map((y) => (
                <path key={y} d={`M0 ${y} C 70 ${y}, 70 210, 140 210`} className={reduce ? undefined : s.flow} vectorEffect="non-scaling-stroke" />
              ))}
            </g>
            <line className={s.mob} x1="70" y1="0" x2="70" y2="420" stroke={GOLD} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          </svg>

          <div className={s.hub}>
            <span className={s.pill}>Rent → longs</span>
            <motion.div className={s.tile} initial={false}
              animate={on && !reduce ? { scale: [1, 1.06, 1] } : {}} transition={{ duration: 1.2, delay: 0.6, ease: EASE }}>
              <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
                <defs><linearGradient id="eg-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--line)" /><stop offset="1" stopColor={GOLD} /></linearGradient></defs>
                <path d="M8 28 L28 10 L48 28 V46 H8 Z" fill="none" stroke="url(#eg-g)" strokeWidth="3" strokeLinejoin="round" />
                <path d="M20 36 h16 M28 28 v16" stroke="url(#eg-g)" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </motion.div>
            <span className={s.hubLabel}>Shiller funding</span>
          </div>

          <svg className={s.arrow} viewBox="0 0 90 40" aria-hidden="true">
            <line x1="8" y1="20" x2="78" y2="20" stroke={GOLD} strokeWidth="1.5" className={reduce ? undefined : s.flow} />
            <path d="M72 14 l8 6 -8 6" fill="none" stroke={GOLD} strokeWidth="1.5" />
          </svg>

          <motion.div className={s.result} initial={reduce ? false : { opacity: 0, x: 20 }}
            animate={on ? { opacity: 1, x: 0 } : {}} transition={t(0.5)}>
            <span className={s.pill}>Backtest · 1× long</span>
            <p className={s.rline}>Median return, 200 cities, 2015–26</p>
            <div className={s.big}>
              <span className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>+7.7% per year</span>
              <Count run={on} reduce={reduce} />
            </div>
            <p className={s.small}>of which rent carry +45 pts · not guaranteed</p>
          </motion.div>
        </div>

        <p className={s.foot}>Funding settles every 8h · longs earn rent yield − cash rate · crowded side pays the premium</p>
      </div>
    </section>
  );
}
