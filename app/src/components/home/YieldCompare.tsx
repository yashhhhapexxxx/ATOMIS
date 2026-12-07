"use client";

import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

const EASE = [0.22, 1, 0.36, 1] as const;
const MAX = 10;
const GOLD = "linear-gradient(90deg, #d9d9d9 0%, #af8e5b 100%)";
const GREY = "#c9cbc6";

type Row = { name: string; value: number; tag?: string; caption?: string; winner?: boolean; icon: "blocks" | "bond" | "bank" | "chart" };

const ROWS: Row[] = [
  { name: "Atomis housing perps", value: 5.87, tag: "RENT · 200 CITIES", caption: "Median gross rent yield across 200 US metros", winner: true, icon: "blocks" },
  { name: "US Treasuries", value: 3.8, caption: "12-month average 3-month T-bill", icon: "bond" },
  { name: "Bank savings", value: 0.6, icon: "bank" },
  { name: "Price-only housing perps", value: 0, caption: "No rent paid to longs", icon: "chart" },
];

const HIST = [
  { label: "0–4%", n: 12 },
  { label: "4–5%", n: 38 },
  { label: "5–6%", n: 61 },
  { label: "6–7%", n: 56 },
  { label: "7–8%", n: 26 },
  { label: "8%+", n: 8 },
];

const micro = "text-[11px] font-semibold uppercase tracking-[1.4px] text-muted";

function Icon({ kind, gold }: { kind: Row["icon"]; gold?: boolean }) {
  const stroke = gold ? "#8a6a38" : "#17211d";
  const p = { fill: "none", stroke, strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <span
      aria-hidden
      className="grid h-11 w-11 shrink-0 place-items-center rounded-xl"
      style={{ background: gold ? "linear-gradient(135deg,#f4efe6,#e6d6bb)" : "#f1f1ef" }}
    >
      <svg width="22" height="22" viewBox="0 0 24 24">
        {kind === "blocks" && (<><path {...p} d="M3 21h18M5 21V10l4-3v14M9 21V5l6-2v18M15 21V9l4 2v10" /><path {...p} d="M12 8h.01M12 12h.01M12 16h.01" /></>)}
        {kind === "bond" && (<><path {...p} d="M3 9l9-5 9 5M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18" /></>)}
        {kind === "bank" && (<><rect {...p} x="3" y="6" width="18" height="13" rx="3" /><path {...p} d="M16 12.5h.01M3 10h18" /></>)}
        {kind === "chart" && (<><path {...p} d="M3 20h18M4 16l5-5 4 3 7-8" /></>)}
      </svg>
    </span>
  );
}

function Bar({ value, winner, index, show, reduce }: { value: number; winner?: boolean; index: number; show: boolean; reduce: boolean }) {
  const pct = Math.min(100, (value / MAX) * 100);
  return (
    <div
      role="img"
      aria-label={`${value}% yield on a 0 to ${MAX}% scale`}
      className="relative h-[6px] w-full overflow-hidden rounded-full bg-[#ececea]"
    >
      <motion.div
        className="absolute inset-y-0 left-0 rounded-full"
        style={{ background: winner ? GOLD : GREY, width: `${pct}%`, transformOrigin: "left" }}
        initial={reduce ? false : { scaleX: 0 }}
        animate={show || reduce ? { scaleX: 1 } : { scaleX: 0 }}
        transition={{ duration: 1.3, ease: EASE, delay: 0.15 + index * 0.14 }}
      />
    </div>
  );
}

export default function YieldCompare() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const reduce = !!useReducedMotion();
  const histMax = Math.max(...HIST.map((h) => h.n));

  return (
    <section aria-labelledby="yield-compare-title" className="w-full bg-[#f7f7f5] py-24 md:py-36 text-text">
      <div className="mx-auto max-w-[1180px] px-5 md:px-8">
        <div className="grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-end">
          <div>
            <span className="inline-flex items-center rounded-full border border-line bg-white px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[1.4px] text-text">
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

        <div ref={ref} className="mt-14 flex flex-col gap-3">
          {ROWS.map((r, i) => (
            <div
              key={r.name}
              className="grid grid-cols-1 items-center gap-4 rounded-[20px] bg-white px-5 py-5 md:grid-cols-[minmax(260px,1.1fr)_2fr_auto] md:gap-8 md:px-7 md:py-6"
              style={{ boxShadow: r.winner ? "0 10px 40px #af8e5b1f, inset 0 0 0 1px #e8dcc8" : "0 1px 0 #00000008" }}
            >
              <div className="flex items-center gap-4">
                <Icon kind={r.icon} gold={r.winner} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[16px] font-medium">{r.name}</span>
                    {r.tag && (
                      <span className="rounded-full bg-[#f3ece0] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[1.2px] text-[#8a6a38]">
                        {r.tag}
                      </span>
                    )}
                  </div>
                  {r.caption && <p className="mt-1 text-[12.5px] text-muted">{r.caption}</p>}
                </div>
              </div>
              <div className="flex items-center gap-4 md:contents">
                <Bar value={r.value} winner={r.winner} index={i} show={inView} reduce={reduce} />
                <span
                  className="num min-w-[4.5ch] text-right text-[clamp(1.6rem,3vw,2.4rem)] font-light tracking-[-0.03em]"
                  style={{ color: r.winner ? "#8a6a38" : undefined }}
                >
                  {r.value === 0 ? "0%" : `${r.value}%`}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-8 grid gap-3 md:grid-cols-3">
          <div className="rounded-[20px] bg-white p-6">
            <div className={micro}>Top city</div>
            <div className="num mt-4 text-[2.4rem] font-light leading-none tracking-[-0.03em]">9.73%</div>
            <p className="mt-3 text-[13px] text-muted">Binghamton, NY gross rent yield</p>
          </div>
          <div className="rounded-[20px] bg-white p-6">
            <div className={micro}>Beat treasuries</div>
            <div className="num mt-4 text-[2.4rem] font-light leading-none tracking-[-0.03em]">
              193 <span className="text-muted">/ 201</span>
            </div>
            <p className="mt-3 text-[13px] text-muted">markets yield more than 3.80%</p>
          </div>
          <div className="rounded-[20px] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={micro}>Backtest 2015–26</div>
              <span className="rounded-full border border-line px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[1.2px] text-muted">
                Backtest · not guaranteed
              </span>
            </div>
            <div className="num mt-4 text-[2.4rem] font-light leading-none tracking-[-0.03em]">
              +7.7%<span className="text-[1.1rem] text-muted">/yr</span>
            </div>
            <p className="mt-3 text-[13px] text-muted">1× long, median of 200 cities; rent carry added +45 pts</p>
          </div>
        </div>

        <figure className="mt-3 rounded-[20px] bg-white p-6">
          <figcaption className={micro}>Rent yield across 200 cities</figcaption>
          <div className="mt-5 flex h-24 items-end gap-2 md:gap-3">
            {HIST.map((h, i) => (
              <div key={h.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span className="num text-[11px] text-muted">{h.n}</span>
                <motion.div
                  role="img"
                  aria-label={`${h.n} cities with ${h.label} rent yield`}
                  className="w-full rounded-t-md"
                  style={{ height: `${(h.n / histMax) * 70}%`, background: h.label === "5–6%" ? GOLD : "#e3e3e0", transformOrigin: "bottom" }}
                  initial={reduce ? false : { scaleY: 0 }}
                  whileInView={{ scaleY: 1 }}
                  viewport={{ once: true, amount: 0.5 }}
                  transition={{ duration: 0.9, ease: EASE, delay: i * 0.06 }}
                />
                <span className="num text-[10.5px] text-muted">{h.label}</span>
              </div>
            ))}
          </div>
        </figure>

        <p className="mt-8 text-[10.5px] font-medium uppercase leading-relaxed tracking-[1.2px] text-muted">
          Rent yield: Zillow ZORI × 12 ÷ ZHVI, Oct 2026 · Treasuries 3.3% · Bank savings: national average · Backtest: real Zillow history, 93.6% of 25,995 rolling 12-month windows profitable · Past results do not predict future returns
        </p>
      </div>
    </section>
  );
}
