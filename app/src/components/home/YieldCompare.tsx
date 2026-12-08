"use client";
// H3 · Yield compare. Two interactive charts and three stat tiles, all on the existing figures.
//  1. What each option pays per year: hover a row and the headline rolls to it; switch bars ⇄ columns.
//  2. Rent yield across 200 cities: particle columns that pour in and stir under the pointer.
//  3. Beat treasuries as a 201-dot grid, top city, backtest.
import { useCallback, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { ChartBar, Rows } from "@phosphor-icons/react";
import RollNumber from "./yield/RollNumber";
import ParticleColumns from "./yield/ParticleColumns";

const EASE = [0.32, 0.72, 0, 1] as const;
const MAX = 10;

type Row = { name: string; short: string; value: number; tag?: string; caption: string };
const ROWS: Row[] = [
  { name: "Atomis housing perps", short: "Atomis", value: 5.87, tag: "RENT · 200 CITIES", caption: "Median gross rent yield across 200 US metros" },
  { name: "US Treasuries", short: "Treasuries", value: 3.8, caption: "12-month average 3-month T-bill" },
  { name: "Bank savings", short: "Savings", value: 0.6, caption: "Bank savings" },
  { name: "Price-only housing perps", short: "Price-only", value: 0, caption: "No rent paid to longs" },
];

const HIST = [
  { label: "0–4%", n: 12 },
  { label: "4–5%", n: 38 },
  { label: "5–6%", n: 61 },
  { label: "6–7%", n: 56 },
  { label: "7–8%", n: 26 },
  { label: "8%+", n: 8 },
];
const MEDIAN_BUCKET = 2;
const TOTAL = HIST.reduce((a, h) => a + h.n, 0);

const micro = "text-[11px] font-semibold tracking-[1.4px] text-muted";
const fmt = (v: number) => (v === 0 ? "0.00" : v.toFixed(2));

function YieldCard({ show, reduce }: { show: boolean; reduce: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const [view, setView] = useState<"rows" | "cols">("rows");
  const r = ROWS[hover ?? 0];
  return (
    <div className="yc-card">
      <div className="flex items-start justify-end gap-4">
        <div className="yc-switch" role="group" aria-label="Chart view">
          <button type="button" aria-label="Bars" aria-pressed={view === "rows"} onClick={() => setView("rows")}><Rows size={16} /></button>
          <button type="button" aria-label="Columns" aria-pressed={view === "cols"} onClick={() => setView("cols")}><ChartBar size={16} /></button>
        </div>
      </div>
      <div className="-mt-8 flex items-baseline gap-3">
        <RollNumber value={`${fmt(r.value)}%`} className={`yc-hero ${(hover ?? 0) === 0 ? "is-accent" : ""}`} />
        <span className="text-[14px] text-muted">{r.name}</span>
      </div>
      <p className="mt-1 min-h-[1.4em] text-[13px] text-muted">{r.caption}</p>

      {view === "rows" ? (
        <ul className="yc-rows" onPointerLeave={() => setHover(null)}>
          {ROWS.map((row, i) => (
            <li key={row.name} onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
              className={`yc-row ${hover === i ? "is-hover" : ""}`}>
              <motion.span className={`yc-fill ${i === 0 ? "is-accent" : ""}`}
                style={{ width: `${Math.max(1.5, (row.value / MAX) * 100)}%` }}
                initial={reduce ? false : { scaleX: 0 }} animate={show || reduce ? { scaleX: 1 } : { scaleX: 0 }}
                transition={{ duration: 1.1, ease: EASE, delay: 0.1 + i * 0.1 }} />
              <span className="yc-row-name">{row.name}{row.tag && <span className="yc-tag">{row.tag}</span>}</span>
              <span className="num yc-row-val">{row.value === 0 ? "0%" : `${row.value}%`}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="yc-cols" onPointerLeave={() => setHover(null)}>
          {ROWS.map((row, i) => (
            <div key={row.name} className={`yc-col ${hover === i ? "is-hover" : ""}`} onPointerEnter={() => setHover(i)} tabIndex={0} onFocus={() => setHover(i)}>
              <span className="num yc-col-val">{row.value === 0 ? "0%" : `${row.value}%`}</span>
              <div className="yc-col-track">
                <motion.span className={`yc-col-fill ${i === 0 ? "is-accent" : ""}`} style={{ height: `${Math.max(2, (row.value / MAX) * 100)}%` }}
                  initial={reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.9, ease: EASE, delay: i * 0.08 }} />
              </div>
              <span className="yc-col-name">{row.short}</span>
            </div>
          ))}
        </div>
      )}
      <table className="sr-only"><caption>Yield per year</caption><tbody>{ROWS.map((row) => <tr key={row.name}><th>{row.name}</th><td>{row.value}%</td></tr>)}</tbody></table>
    </div>
  );
}

function HistCard() {
  const [active, setActive] = useState<number | null>(null);
  const onActive = useCallback((i: number | null) => setActive(i), []);
  const b = HIST[active ?? MEDIAN_BUCKET];
  return (
    <figure className="yc-card">
      <figcaption className={micro}>Rent yield across 200 cities</figcaption>
      <div className="mt-3 flex items-baseline gap-3">
        <RollNumber value={String(b.n)} className="yc-hero" />
        <span className="text-[14px] text-muted num">{b.label}</span>
      </div>
      <ParticleColumns data={HIST} accent={MEDIAN_BUCKET} active={active} onActive={onActive} />
      <div className="yc-hist-labels">{HIST.map((h, i) => <span key={h.label} className={`num ${(active ?? MEDIAN_BUCKET) === i ? "is-on" : ""}`}>{h.label}</span>)}</div>
      <table className="sr-only"><caption>Cities by rent yield</caption><tbody>{HIST.map((h) => <tr key={h.label}><th>{h.label}</th><td>{h.n}</td></tr>)}</tbody></table>
    </figure>
  );
}

function Waffle({ show }: { show: boolean }) {
  return (
    <div className="yc-waffle" role="img" aria-label="193 of 201 markets yield more than 3.80%">
      {Array.from({ length: TOTAL }, (_, i) => (
        <motion.i key={i} className={i < 193 ? "is-on" : ""} initial={{ opacity: 0, scale: 0.4 }}
          animate={show ? { opacity: 1, scale: 1 } : {}} transition={{ duration: 0.4, ease: EASE, delay: 0.2 + i * 0.004 }} />
      ))}
    </div>
  );
}

export default function YieldCompare() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.25 });
  const reduce = !!useReducedMotion();

  return (
    <section aria-labelledby="yield-compare-title" className="w-full bg-[var(--surface-sunk)] py-24 md:py-36 text-text">
      <div className="mx-auto max-w-[1180px] px-5 md:px-8">
        <div className="grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-end">
          <div>
            <span className="inline-flex items-center rounded-full border border-line bg-surface px-4 py-2 text-[11px] font-semibold tracking-[1.4px] text-text">
              Atomis vs price-only
            </span>
            <h2 id="yield-compare-title" className="mt-6 text-[clamp(2.4rem,5.6vw,4.6rem)] font-light leading-[1.02] tracking-[-0.035em]">
              Housing exposure
              <br />
              that pays rent
            </h2>
          </div>
          <p className="max-w-[420px] text-[15px] leading-relaxed text-muted md:justify-self-end md:pb-2">
            Every Atomis housing perp pays longs the city&apos;s real rental yield through funding. Price-only housing products pay you nothing for holding.
          </p>
        </div>

        <div ref={ref} className="mt-14 grid gap-3 lg:grid-cols-[1.15fr_1fr]">
          <YieldCard show={inView} reduce={reduce} />
          <HistCard />
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div className="yc-card">
            <div className={micro}>Beat treasuries</div>
            <div className="num mt-3 text-[2.4rem] font-light leading-none tracking-[-0.03em]">193 <span className="text-muted">/ 201</span></div>
            <Waffle show={inView} />
            <p className="mt-3 text-[13px] text-muted">markets yield more than 3.80%</p>
          </div>
          <div className="yc-card">
            <div className={micro}>Top city</div>
            <div className="num mt-3 text-[2.4rem] font-light leading-none tracking-[-0.03em]">9.73%</div>
            <p className="mt-3 text-[13px] text-muted">Binghamton, NY gross rent yield</p>
          </div>
          <div className="yc-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={micro}>Backtest 2015–26</div>
              <span className="rounded-full border border-line px-2 py-1 text-[9.5px] font-semibold tracking-[1.2px] text-muted">Backtest · not guaranteed</span>
            </div>
            <div className="num mt-3 text-[2.4rem] font-light leading-none tracking-[-0.03em]">+7.7%<span className="text-[1.1rem] text-muted">/yr</span></div>
            <p className="mt-3 text-[13px] text-muted">1× long, median of 200 cities; rent carry added +45 pts</p>
          </div>
        </div>

        <p className="mt-8 text-[10.5px] font-medium leading-relaxed tracking-[1.2px] text-muted">
          Sources: Zillow ZORI and ZHVI, Oct 2026. Past results do not predict future returns.
        </p>
      </div>
    </section>
  );
}
