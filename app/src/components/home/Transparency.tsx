"use client";

import { useEffect, useRef, useState } from "react";
import { useTiles } from "@/lib/data";
import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import { MIAMI_SERIES } from "./transparency/data";

const EASE = [0.22, 1, 0.36, 1] as const;
const EXPLORER =
  "https://explorer.solana.com/address/EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ?cluster=devnet";
const micro = "text-[11px] font-semibold uppercase tracking-[1.4px]";

const BG = [
  "radial-gradient(60% 55% at 85% 10%, rgba(255,243,214,0.95) 0%, rgba(255,243,214,0) 70%)",
  "radial-gradient(55% 60% at 55% 40%, rgba(233,196,138,0.9) 0%, rgba(233,196,138,0) 75%)",
  "radial-gradient(70% 80% at 10% 100%, rgba(58,37,22,0.95) 0%, rgba(58,37,22,0) 70%)",
  "radial-gradient(50% 50% at 25% 30%, rgba(200,147,90,0.85) 0%, rgba(200,147,90,0) 80%)",
  "linear-gradient(135deg, #a8763f 0%, #c8935a 45%, #e9c48a 100%)",
].join(",");

const NOISE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const fmt = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

const W = 480;
const H = 150;
const PAD = 6;

function buildPaths() {
  const vs = MIAMI_SERIES.map((p) => p.v);
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const pts = vs.map((v, i) => [
    PAD + (i / (vs.length - 1)) * (W - PAD * 2),
    PAD + (1 - (v - min) / (max - min || 1)) * (H - PAD * 2),
  ]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${H} L${pts[0][0].toFixed(1)},${H} Z`;
  return { line, area, min, max, last: pts[pts.length - 1] };
}
const PATHS = buildPaths();
const LAST = MIAMI_SERIES[MIAMI_SERIES.length - 1];
const FIRST = MIAMI_SERIES[0];

function CountUp({ to, run, reduce }: { to: number; run: boolean; reduce: boolean }) {
  const [val, setVal] = useState(reduce ? to : to * 0.92);
  useEffect(() => {
    if (!run || reduce) return;
    const c = animate(to * 0.92, to, { duration: 1.4, ease: EASE, onUpdate: setVal });
    return () => c.stop();
  }, [run, reduce, to]);
  return <>{fmt(val)}</>;
}

const STATS = [
  { k: "FEEDS", v: "feeds" },
  { k: "3-of-5", v: "council commit–reveal" },
  { k: "sha256", v: "of every source file on-chain" },
  { k: "Attested", v: "owner home values stay off-chain: value range only" },
];

export default function Transparency() {
  // live count from the indexer data, so the number never goes stale
  const feedCount = useTiles().data?.tiles.length;
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });
  const reduce = !!useReducedMotion();
  const show = inView || reduce;

  return (
    <section
      aria-labelledby="transparency-title"
      className="relative isolate w-full overflow-hidden"
      style={{ background: BG, minHeight: 560 }}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-[0.18] mix-blend-overlay" style={{ backgroundImage: NOISE }} />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ background: "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(40,24,12,0.25) 100%)" }} />

      <div ref={ref} className="mx-auto grid max-w-[1240px] items-center gap-12 px-6 py-20 md:grid-cols-2 md:px-10 md:py-24">
        {/* Left */}
        <motion.div
          className="flex flex-col items-center text-center"
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={show ? { opacity: 1, y: 0 } : undefined}
          transition={{ duration: 0.8, ease: EASE }}
        >
          <span className={`${micro} rounded-full bg-white px-3.5 py-1.5 text-[#17211d]`}>On-chain verified</span>
          <h2 id="transparency-title" className="mt-6 text-[48px] font-light leading-[1.05] tracking-[-1.5px] text-white md:text-[64px]">
            Transparency
          </h2>
          <p className="mt-5 max-w-[440px] text-[16px] leading-[1.55] text-white/85 md:text-[17px]">
            Every price, funding payment and market resolution is checked against public sources and settled on Solana.
          </p>
          <a
            href={EXPLORER}
            target="_blank"
            rel="noopener noreferrer"
            className={`${micro} mt-8 inline-flex items-center gap-3 rounded-full border border-white/30 bg-white/20 py-1.5 pl-5 pr-1.5 text-white backdrop-blur-md transition-colors hover:bg-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}
          >
            Oracle program → Solana Explorer
            <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-black">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 17L17 7M9 7h8v8" />
              </svg>
            </span>
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <ul className="mt-10 grid w-full max-w-[640px] grid-cols-2 sm:grid-cols-4 gap-4 border-t border-white/25 pt-6 text-white">
            {STATS.map((s) => (
              <li key={s.v} className="flex flex-col items-center gap-1">
                <span className="text-[22px] font-light leading-none">{s.k === "FEEDS" ? (feedCount ? String(feedCount) : "200+") : s.k}</span>
                <span className="text-[11px] uppercase leading-snug tracking-[1.2px] text-white/75">{s.v}</span>
              </li>
            ))}
          </ul>
        </motion.div>

        {/* Right card */}
        <motion.figure
          className="w-full rounded-2xl bg-white p-6 shadow-[0_24px_60px_-20px_rgba(58,37,22,0.45)] md:p-7"
          initial={reduce ? false : { opacity: 0, y: 32 }}
          animate={show ? { opacity: 1, y: 0 } : undefined}
          transition={{ duration: 0.9, ease: EASE, delay: 0.1 }}
        >
          <figcaption className={`${micro} text-[#7d817c]`}>Miami home value · Oracle median</figcaption>
          <div className="my-4 h-px bg-[#ececea]" />
          <p className="flex items-baseline gap-2 text-[#17211d]">
            <span className="text-[40px] font-light leading-none tracking-[-1px] tabular-nums md:text-[46px]">
              <CountUp to={LAST.v} run={show} reduce={reduce} />
            </span>
            <span className="text-[12px] font-medium text-[#9a9d98]">USD</span>
          </p>

          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="mt-5 h-auto w-full"
            role="img"
            aria-label={`Miami home value, monthly oracle median from ${FIRST.d} (${fmt(FIRST.v)}) to ${LAST.d} (${fmt(LAST.v)}); range ${fmt(PATHS.min)} to ${fmt(PATHS.max)}.`}
          >
            <defs>
              <linearGradient id="tp-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#af8e5b" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#af8e5b" stopOpacity="0" />
              </linearGradient>
            </defs>
            <motion.path
              d={PATHS.area}
              fill="url(#tp-area)"
              initial={reduce ? false : { opacity: 0 }}
              animate={show ? { opacity: 1 } : undefined}
              transition={{ duration: 1, delay: 0.9 }}
            />
            <motion.path
              d={PATHS.line}
              fill="none"
              stroke="#af8e5b"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={reduce ? false : { pathLength: 0 }}
              animate={show ? { pathLength: 1 } : undefined}
              transition={{ duration: 1.6, ease: EASE }}
            />
            <motion.circle
              cx={PATHS.last[0]}
              cy={PATHS.last[1]}
              r={3.5}
              fill="#af8e5b"
              initial={reduce ? false : { opacity: 0 }}
              animate={show ? { opacity: 1 } : undefined}
              transition={{ delay: 1.5 }}
            />
          </svg>
          <div className="mt-1 flex justify-between text-[10px] uppercase tracking-[1px] text-[#9a9d98]">
            <span>{FIRST.d.slice(0, 7)}</span>
            <span>{LAST.d.slice(0, 7)}</span>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-1.5">
            {["Zillow", "Realtor.com", "FHFA"].map((s) => (
              <span key={s} className="rounded-full bg-[#f4efe6] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[1.2px] text-[#8a6a38]">
                {s}
              </span>
            ))}
            <span className="px-1 text-[10px] font-semibold uppercase tracking-[1.2px] text-[#9a9d98]">→ Median</span>
          </div>
          <p className="mt-4 text-[11px] text-[#9a9d98]">
            3 independent sources · max 0.6% apart · as of {LAST.d}
          </p>
        </motion.figure>
      </div>
    </section>
  );
}
