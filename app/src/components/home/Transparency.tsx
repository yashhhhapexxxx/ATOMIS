"use client";
// H8 · Transparency. Name, then what it means, then one line. Left: the proof points, short, with the
// fine print behind ⓘ. Right: the Miami oracle median you can scrub, fed by its three sources.
import { ArrowUpRight } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { useTiles } from "@/lib/data";
import InfoDot from "../InfoDot";
import RollNumber from "./yield/RollNumber";
import { MIAMI_SERIES } from "./transparency/data";

const EASE = [0.32, 0.72, 0, 1] as const;
const EXPLORER = "https://explorer.solana.com/address/EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ?cluster=devnet";
const fmt = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

const W = 480, H = 160, PAD = 8;
const VS = MIAMI_SERIES.map((p) => p.v);
const MIN = Math.min(...VS), MAX = Math.max(...VS);
const X = (i: number) => PAD + (i / (VS.length - 1)) * (W - PAD * 2);
const Y = (v: number) => PAD + (1 - (v - MIN) / (MAX - MIN || 1)) * (H - PAD * 2);
const LINE = VS.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
const AREA = `${LINE} L${X(VS.length - 1)},${H} L${X(0)},${H} Z`;
const LAST = MIAMI_SERIES.length - 1;
const FIRST_D = MIAMI_SERIES[0].d, LAST_D = MIAMI_SERIES[LAST].d;

// three sources feeding one median
const SRC = ["Zillow", "Realtor.com", "FHFA"];
const SY = [16, 44, 72], MX = 330, MY = 44;
const FEED = SY.map((y) => `M96 ${y} C 220 ${y}, 220 ${MY}, ${MX - 46} ${MY}`);

const DARK = { color: "#EEF1F4", "--text": "#EEF1F4", "--text-2": "#B3BCC7", "--text-3": "#8592A1", "--surface-sunk": "rgba(255,255,255,.08)", "--surface-raise": "#222C3B", "--line": "rgba(255,255,255,.14)" } as React.CSSProperties;

export default function Transparency() {
  const feeds = useTiles().data?.tiles.length; // live count from the indexer, never stale
  const ref = useRef<HTMLDivElement>(null);
  const show = useInView(ref, { once: true, amount: 0.3 });
  const reduce = !!useReducedMotion();
  const on = show || reduce;
  const [hi, setHi] = useState<number | null>(null);
  const idx = hi ?? LAST;

  const STATS = [
    { k: feeds ? String(feeds) : "200+", v: "feeds" },
    { k: "3-of-5", v: "council", info: <>3-of-5 council <b>commit–reveal</b>.</> },
    { k: "sha256", v: "source files", info: <>sha256 of <b>every source file</b> on-chain.</> },
    { k: "Attested", v: "home values", info: <>Owner home values stay off-chain: <b>value range only</b>.</> },
  ];
  const rise = (d: number) => ({ initial: reduce ? false : { opacity: 0, y: 20 }, animate: on ? { opacity: 1, y: 0 } : undefined, transition: { duration: 0.8, ease: EASE, delay: d } });

  const scrub = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    setHi(Math.max(0, Math.min(LAST, Math.round(((x - PAD) / (W - PAD * 2)) * LAST))));
  };

  return (
    <section aria-labelledby="transparency-title" className="tp-section">
      <div ref={ref} className="tp-inner">
        <div className="tp-copy" style={DARK}>
          <motion.div {...rise(0)}>
            <h2 id="transparency-title" className="pcards-h2">Transparency</h2>
            <p className="pcards-lead">On-chain verified</p>
            <p className="pcards-sub">Every price, funding payment and market resolution is checked against public sources and settled on Solana.</p>
          </motion.div>

          <ul className="tp-stats">
            {STATS.map((s, i) => (
              <motion.li key={s.v} className="tp-stat" {...rise(0.15 + i * 0.08)}>
                <span className="tp-stat-k">{s.k}</span>
                <span className="tp-stat-v">
                  {s.v}
                  {s.info && <> <InfoDot label={`More about: ${s.k}`} align={i > 1 ? "right" : "left"}>{s.info}</InfoDot></>}
                </span>
              </motion.li>
            ))}
          </ul>

          <motion.a {...rise(0.5)} href={EXPLORER} target="_blank" rel="noopener noreferrer" className="tp-link">
            Oracle program on Solana Explorer <ArrowUpRight size={16} aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </motion.a>
        </div>

        <motion.figure className="tp-card" {...rise(0.1)}>
          <figcaption className="tp-cap">
            Miami home value · Oracle median
            <InfoDot label="About this chart" align="right">3 independent sources, <b>max 0.6% apart</b>, as of {LAST_D}.</InfoDot>
          </figcaption>
          <p className="tp-value">
            <RollNumber value={fmt(VS[idx])} className="tp-num" />
            <span className="tp-date">{MIAMI_SERIES[idx].d.slice(0, 7)}</span>
          </p>

          <svg viewBox={`0 0 ${W} ${H}`} className="tp-chart" onPointerMove={scrub} onPointerLeave={() => setHi(null)}
            role="img" aria-label={`Miami home value, monthly oracle median from ${FIRST_D} (${fmt(VS[0])}) to ${LAST_D} (${fmt(VS[LAST])}); range ${fmt(MIN)} to ${fmt(MAX)}.`}>
            <defs>
              <linearGradient id="tp-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--brass)" stopOpacity="0.18" />
                <stop offset="100%" stopColor="var(--brass)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <motion.path d={AREA} fill="url(#tp-area)" initial={reduce ? false : { opacity: 0 }} animate={on ? { opacity: 1 } : undefined} transition={{ duration: 1, delay: 1 }} />
            <motion.path d={LINE} className="tp-line" initial={reduce ? false : { pathLength: 0 }} animate={on ? { pathLength: 1 } : undefined} transition={{ duration: 1.6, ease: EASE, delay: 0.3 }} />
            <line x1={X(idx)} x2={X(idx)} y1={0} y2={H} className="tp-cross" style={{ opacity: hi === null ? 0 : 1 }} />
            <motion.circle r={5} className="tp-dot" initial={false} animate={{ cx: X(idx), cy: Y(VS[idx]), opacity: on ? 1 : 0 }}
              transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 400, damping: 34 }} />
          </svg>
          <div className="tp-axis"><span>{FIRST_D.slice(0, 7)}</span><span>{LAST_D.slice(0, 7)}</span></div>

          <svg viewBox="0 0 440 88" className="tp-feed" role="img" aria-label="Zillow, Realtor.com and FHFA feed one median">
            {FEED.map((d, k) => <path key={k} d={d} className="tp-feed-wire" />)}
            {!reduce && FEED.flatMap((d, k) => [0, 1].map((j) => (
              <circle key={`${k}${j}`} r={3.5} className="tp-feed-pk">
                <animateMotion dur="2.4s" begin={`${-(k * 0.5 + j * 1.2)}s`} repeatCount="indefinite" path={d} />
              </circle>
            )))}
            {SRC.map((s, k) => (
              <g key={s}>
                <rect x={0} y={SY[k] - 11} width={96} height={22} rx={11} className="tp-chip" />
                <text x={48} y={SY[k] + 4} textAnchor="middle" className="tp-chip-t">{s}</text>
              </g>
            ))}
            <rect x={MX - 46} y={MY - 14} width={92} height={28} rx={14} className="tp-median" />
            <text x={MX} y={MY + 5} textAnchor="middle" className="tp-median-t">Median</text>
          </svg>
        </motion.figure>
      </div>
    </section>
  );
}
