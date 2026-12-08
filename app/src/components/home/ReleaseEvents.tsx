"use client";
// H5 · Every data release is an event.
// One picture carries the idea: the housing index (top) is flat for a month and jumps only when a source
// prints; the prediction market on the next print (bottom) moves every day and settles at the print.
// Hover or drag across either chart for a shared crosshair. Four small figures follow, details behind ⓘ.
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import InfoDot from "../InfoDot";

const NeuroNoise = dynamic(() => import("@paper-design/shaders-react").then((m) => m.NeuroNoise), { ssr: false });
const BACK = "#141B26", MID = "#B5832A", FRONT = "#ffd3a8"; // shader needs literal colours
const EASE = [0.32, 0.72, 0, 1] as const;

// ---- illustrative series: 3 monthly prints, one market per print ----
const DAYS = 90;
const PRINTS = [
  { day: 30, src: "Zillow ZHVI", up: true },
  { day: 60, src: "Realtor.com", up: false },
  { day: 90, src: "FHFA HPI", up: true },
];
function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
function series() {
  const r = rng(7), idx: number[] = [], yes: number[] = [];
  let level = 100, p = 50, pi = 0;
  for (let d = 0; d <= DAYS; d++) {
    const pr = PRINTS[pi];
    if (pr && d === pr.day) { level += pr.up ? 0.4 : -0.25; p = pr.up ? 100 : 0; }
    else if (pr) {
      const left = (pr.day - d) / 30; // drift toward the outcome as the print nears
      const target = pr.up ? 72 : 28;
      p += (target - p) * 0.08 * (1 - left) + (r() - 0.5) * 18 * Math.sqrt(left + 0.15);
      p = Math.max(4, Math.min(96, p));
    }
    idx.push(level); yes.push(p);
    if (pr && d === pr.day) { pi++; p = 50; }
  }
  return { idx, yes };
}

const DATA = series();
const VW = 1000, TOP_H = 120, BOT_H = 150, GAP = 36;
function ReleaseChart({ reduce }: { reduce: boolean }) {
  const { idx, yes } = DATA;
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const inView = useInView(svgRef, { once: true, amount: 0.4 });
  const x = (d: number) => (d / DAYS) * VW;
  const iMin = Math.min(...idx) - 0.15, iMax = Math.max(...idx) + 0.15;
  const yI = (v: number) => 10 + (1 - (v - iMin) / (iMax - iMin)) * (TOP_H - 20);
  const yP = (v: number) => TOP_H + GAP + 8 + (1 - v / 100) * (BOT_H - 16);
  const stepPath = idx.map((v, d) => (d === 0 ? `M0 ${yI(v)}` : `H${x(d)} V${yI(v)}`)).join(" ");
  const yesPath = yes.map((v, d) => `${d ? "L" : "M"}${x(d).toFixed(1)} ${yP(v).toFixed(1)}`).join(" ");
  const H = TOP_H + GAP + BOT_H + 24;
  const day = hover ?? 74; // resting on a mid-month day, where the market is live and the index is flat
  const onMove = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    setHover(Math.max(0, Math.min(DAYS, Math.round(((e.clientX - r.left) / r.width) * DAYS))));
  };
  const draw = { initial: reduce ? false : { pathLength: 0 }, animate: inView || reduce ? { pathLength: 1 } : {}, transition: { duration: 1.8, ease: EASE } } as const;

  return (
    <figure className="re-chart">
      <div className="re-readout" aria-live="polite">
        <span><i className="re-key re-key-idx" />Housing index <b className="num">{idx[day].toFixed(2)}</b></span>
        <span><i className="re-key re-key-yes" />Market on next print <b className="num">YES {Math.round(yes[day])}¢</b></span>
        <span className="re-day num">Day {day}</span>
      </div>
      <svg ref={svgRef} viewBox={`0 0 ${VW} ${H}`} className="re-svg" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}
        role="img" aria-label="Example: the housing index is flat between monthly prints while the prediction market price moves every day">
        {PRINTS.map((p) => (
          <g key={p.day}>
            <line x1={x(p.day)} x2={x(p.day)} y1={0} y2={H - 24} className="re-print" />
            <text x={x(p.day) - 8} y={H - 6} textAnchor="end" className="re-print-label">{p.src}</text>
          </g>
        ))}
        <line x1={0} x2={VW} y1={yP(50)} y2={yP(50)} className="re-mid" />
        <motion.path d={stepPath} className="re-idx" {...draw} />
        <motion.path d={yesPath} className="re-yes" {...draw} transition={{ ...draw.transition, delay: 0.3 }} />
        <line x1={x(day)} x2={x(day)} y1={0} y2={H - 24} className="re-cross" />
        <circle cx={x(day)} cy={yI(idx[day])} r={5} className="re-dot-idx" />
        <circle cx={x(day)} cy={yP(yes[day])} r={5} className="re-dot-yes" />
      </svg>
      <figcaption className="re-cap">Example</figcaption>
    </figure>
  );
}

// ---- figures ----
function Fig({ i, show, reduce, children, value, label, info }: { i: number; show: boolean; reduce: boolean; children: React.ReactNode; value: string; label: string; info: React.ReactNode }) {
  return (
    <motion.div className="re-fig" initial={reduce ? false : { opacity: 0, y: 16 }} animate={show || reduce ? { opacity: 1, y: 0 } : {}} transition={{ duration: 0.7, ease: EASE, delay: i * 0.08 }}>
      <div className="re-fig-viz" aria-hidden="true">{children}</div>
      <div className="re-fig-value num">{value}</div>
      <div className="re-fig-label">{label} <InfoDot label={`About: ${label}`} align={i > 1 ? "right" : "left"}>{info}</InfoDot></div>
    </motion.div>
  );
}

function Figures({ reduce }: { reduce: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const show = useInView(ref, { once: true, amount: 0.3 });
  const t = (d: number) => ({ duration: 1.1, ease: EASE, delay: 0.3 + d });
  return (
    <div ref={ref} className="re-figs">
      <Fig i={0} show={show} reduce={reduce} value="416" label="markets every release" info={<>Two per city on every print: <b>up at all?</b> and <b>up ≥ 0.3%?</b></>}>
        <svg viewBox="0 0 208 40">{Array.from({ length: 416 }, (_, k) => (
          <motion.rect key={k} x={(k % 104) * 2} y={Math.floor(k / 104) * 10 + 2} width={1.4} height={7} rx={0.5} className="re-fill"
            initial={reduce ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : {}} transition={{ duration: 0.3, delay: 0.2 + k * 0.002 }} />
        ))}</svg>
      </Fig>
      <Fig i={1} show={show} reduce={reduce} value="3" label="sources per print" info={<><b>Zillow, Realtor.com and FHFA</b>. Their median is what settles on chain.</>}>
        <svg viewBox="0 0 208 40">
          {[6, 20, 34].map((y, k) => (
            <g key={y}>
              <circle cx={10} cy={y} r={4} className="re-fill" />
              <motion.path d={`M14 ${y} C 90 ${y}, 110 20, 182 20`} className="re-line" initial={reduce ? false : { pathLength: 0 }} animate={show ? { pathLength: 1 } : {}} transition={t(k * 0.12)} />
            </g>
          ))}
          <circle cx={190} cy={20} r={7} className="re-accent" />
        </svg>
      </Fig>
      <Fig i={2} show={show} reduce={reduce} value="92.5%" label="next prints called right" info={<>A simple model, tested out of sample on <b>25,995 city-months</b>. Forecasting housing is a skill, so these markets reward it.</>}>
        <svg viewBox="0 0 208 40">
          <circle cx={20} cy={20} r={16} className="re-track" />
          <motion.circle cx={20} cy={20} r={16} className="re-ring" transform="rotate(-90 20 20)" initial={reduce ? false : { pathLength: 0 }} animate={show ? { pathLength: 0.925 } : {}} transition={t(0)} />
        </svg>
      </Fig>
      <Fig i={3} show={show} reduce={reduce} value="$0.77M" label="left in price-only perps" info={<>Parcl TVL fell from <b>~$33M</b> to $0.77M (DefiLlama, Oct 2026). Price-only housing perps go quiet between prints.</>}>
        <svg viewBox="0 0 208 40">
          <motion.rect x={0} y={6} height={10} rx={3} className="re-track-fill" initial={reduce ? false : { width: 0 }} animate={show ? { width: 200 } : {}} transition={t(0)} />
          <motion.rect x={0} y={24} height={10} rx={3} className="re-accent" initial={reduce ? false : { width: 0 }} animate={show ? { width: 4.7 } : {}} transition={t(0.4)} />
          <text x={150} y={14} className="re-svg-label" textAnchor="end">~$33M</text>
          <text x={12} y={33} className="re-svg-label">now</text>
        </svg>
      </Fig>
    </div>
  );
}

export default function ReleaseEvents() {
  const reduce = useReducedMotion() ?? false;
  const mask = "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.35) 30%, #000 75%)";
  return (
    <section aria-labelledby="release-events-title" className="re-section">
      <NeuroNoise aria-hidden className="absolute inset-0 -z-10 size-full opacity-25" style={{ maskImage: mask, WebkitMaskImage: mask }}
        colorBack={BACK} colorMid={MID} colorFront={FRONT} brightness={0.05} contrast={0.4} speed={reduce ? 0 : 0.4} scale={0.8} />
      <div className="re-inner">
        <div className="pcards-head" style={{ padding: 0, width: "auto" }}>
          <h2 id="release-events-title" className="pcards-h2">Every data release is an event</h2>
          <p className="pcards-lead">Monthly data. Action every day.</p>
          <p className="pcards-sub">Housing indexes print once a month. Atomis opens a market on every city&apos;s next print, so the price moves daily.</p>
        </div>
        <ReleaseChart reduce={reduce} />
        <Figures reduce={reduce} />
      </div>
    </section>
  );
}
