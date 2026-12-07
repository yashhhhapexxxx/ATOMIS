"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { animate, motion, useInView, useReducedMotion } from "framer-motion";

const NeuroNoise = dynamic(
  () => import("@paper-design/shaders-react").then((m) => m.NeuroNoise),
  { ssr: false },
);

const BACK = "#0d0806";
const MID = "#c9893a";
const FRONT = "#ffd3a8";
const GOLD_BORDER = "rgba(255,196,170,0.18)";

const NODES = [
  { label: "ZILLOW ZHVI", cadence: "monthly", cards: ["Austin up next month?|46"] },
  { label: "REALTOR.COM", cadence: "monthly", cards: ["Miami ≥ +0.3%?|58", "Phoenix up next month?|51"] },
  { label: "FHFA HPI", cadence: "monthly", cards: ["US index up?|63"] },
  { label: "NEXT PRINT", cadence: "markets open", cards: [] as string[], next: true },
];

type Stat = {
  value: number;
  decimals: number;
  prefix?: string;
  suffix?: string;
  label: string;
  detail: string;
};

const STATS: Stat[] = [
  { value: 416, decimals: 0, label: "Prediction markets every release cycle", detail: "2 per city: up at all? · up ≥ 0.3%?" },
  { value: 3, decimals: 0, label: "Independent sources per print", detail: "Zillow · Realtor.com · FHFA → median on chain" },
  { value: 92.5, decimals: 1, suffix: "%", label: "Next-print direction called right by a simple model", detail: "Out of sample, 25,995 city-months · forecasting is a skill" },
  { value: 0.77, decimals: 2, prefix: "$", suffix: "M", label: "Where price-only housing perps ended up", detail: "Parcl TVL, down from ~$33M, DefiLlama Oct 2026" },
];

function fmt(s: Stat, v: number) {
  return `${s.prefix ?? ""}${v.toFixed(s.decimals)}${s.suffix ?? ""}`;
}

function CountUp({ stat, run, reduce }: { stat: Stat; run: boolean; reduce: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !run || reduce) return;
    const controls = animate(0, stat.value, {
      duration: 1.4,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        el.textContent = fmt(stat, v);
      },
    });
    return () => controls.stop();
  }, [run, reduce, stat]);
  return <span ref={ref}>{fmt(stat, stat.value)}</span>;
}

function MarketCard({ text, delay, show, reduce }: { text: string; delay: number; show: boolean; reduce: boolean }) {
  const [q, price] = text.split("|");
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10, scale: 0.96 }}
      animate={show || reduce ? { opacity: 1, y: 0, scale: 1 } : undefined}
      transition={{ delay, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-xl bg-white/5 px-3 py-2.5 backdrop-blur-md"
      style={{ border: `1px solid ${GOLD_BORDER}` }}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-mono text-[9px] uppercase tracking-widest text-white/40">Example</span>
        <span className="font-mono text-[11px] tabular-nums" style={{ color: FRONT }}>
          YES {price}¢
        </span>
      </div>
      <p className="text-[13px] leading-snug text-white/85">{q}</p>
    </motion.div>
  );
}

function Timeline({ reduce }: { reduce: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });
  const step = 0.45;

  return (
    <div ref={ref} className="relative mt-12 md:mt-16">
      {/* rail: vertical on mobile, horizontal on md+ */}
      <div aria-hidden className="absolute left-[7px] top-2 bottom-2 w-px bg-white/10 md:left-0 md:right-0 md:top-[7px] md:bottom-auto md:h-px md:w-auto" />
      <motion.div
        aria-hidden
        className="absolute left-[7px] top-2 hidden h-px origin-left md:left-0 md:right-0 md:top-[7px] md:block"
        style={{ background: "linear-gradient(90deg, #e0b45c, #f6b8a0)" }}
        initial={reduce ? false : { scaleX: 0 }}
        animate={inView || reduce ? { scaleX: 1 } : undefined}
        transition={{ duration: step * NODES.length, ease: "linear" }}
      />
      <ol className="relative grid gap-8 md:grid-cols-4 md:gap-5">
        {NODES.map((n, i) => {
          const d = i * step;
          return (
            <li key={n.label} className="relative pl-8 md:pl-0 md:pt-8">
              <motion.span
                aria-hidden
                className="absolute left-0 top-0.5 block size-[15px] rounded-full md:top-0"
                style={{ border: `1px solid ${GOLD_BORDER}`, background: BACK }}
                initial={reduce ? false : { backgroundColor: BACK, boxShadow: "0 0 0 0 rgba(255,196,170,0)" }}
                animate={
                  reduce
                    ? { backgroundColor: n.next ? BACK : FRONT, boxShadow: "0 0 14px 2px rgba(255,196,170,0.45)" }
                    : inView
                      ? {
                          backgroundColor: n.next ? BACK : FRONT,
                          boxShadow: [
                            "0 0 0 0 rgba(255,196,170,0)",
                            "0 0 26px 8px rgba(255,196,170,0.7)",
                            "0 0 14px 2px rgba(255,196,170,0.4)",
                          ],
                        }
                      : undefined
                }
                transition={{ delay: d, duration: 0.9, ease: "easeOut" }}
              />
              {n.next && !reduce && inView && (
                <motion.span
                  aria-hidden
                  className="absolute left-0 top-0.5 block size-[15px] rounded-full md:top-0"
                  style={{ border: `1px solid ${FRONT}` }}
                  initial={{ scale: 1, opacity: 0.8 }}
                  animate={{ scale: 2.4, opacity: 0 }}
                  transition={{ delay: d, duration: 1.8, repeat: Infinity, ease: "easeOut" }}
                />
              )}
              <p className="font-mono text-[11px] uppercase tracking-widest" style={{ color: n.next ? FRONT : "rgba(255,255,255,0.85)" }}>
                {n.label} <span className="text-white/40">· {n.cadence}</span>
              </p>
              <div className="mt-3 flex flex-col gap-2">
                {n.next ? (
                  <p className="text-[13px] leading-snug text-white/55">
                    Markets on every city&apos;s next print open as soon as the last one settles.
                  </p>
                ) : (
                  n.cards.map((c, j) => (
                    <MarketCard key={c} text={c} delay={d + 0.25 + j * 0.15} show={inView} reduce={reduce} />
                  ))
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function ReleaseEvents() {
  const reduce = useReducedMotion() ?? false;
  const statsRef = useRef<HTMLDListElement>(null);
  const statsInView = useInView(statsRef, { once: true, amount: 0.4 });

  const mask = "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.35) 30%, #000 75%)";

  return (
    <div className="w-full">
      <section
        aria-labelledby="release-events-title"
        className="relative isolate flex min-h-[100svh] flex-col justify-center overflow-hidden py-16 text-white md:py-20"
        style={{ background: BACK, paddingInline: "max(1.5rem, calc((100vw - 1180px) / 2 + 1.5rem))" }}
      >
        {(
          <NeuroNoise
            aria-hidden
            className="absolute inset-0 -z-10 size-full opacity-70"
            style={{ maskImage: mask, WebkitMaskImage: mask }}
            colorBack={BACK}
            colorMid={MID}
            colorFront={FRONT}
            brightness={0.05}
            contrast={0.4}
            speed={reduce ? 0 : 0.4}
            scale={0.8}
          />
        )}

        <p className="font-mono text-[11px] uppercase tracking-widest" style={{ color: FRONT }}>
          Every data release is an event
        </p>
        <h2 id="release-events-title" className="mt-4 max-w-3xl text-3xl font-semibold tracking-tight md:text-4xl lg:text-5xl">
          Monthly data.{" "}
          <span className="bg-clip-text text-transparent" style={{ backgroundImage: "linear-gradient(90deg, #e0b45c, #f6b8a0)" }}>
            Action every day.
          </span>
        </h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60">
          Housing indexes print once a month. Atomis opens a prediction market on every city&apos;s next print, so there is
          always something to trade, forecast or hedge.
        </p>

        <Timeline reduce={reduce} />

        <dl ref={statsRef} className="mt-14 grid grid-cols-2 border-t border-white/10 lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.label} className="flex flex-col gap-2 border-l border-white/10 px-4 pt-8 pb-4 md:px-6">
              <dt className="order-2 text-sm leading-snug text-white/60">{s.label}</dt>
              <dd className="order-1 text-4xl font-semibold tracking-tight tabular-nums md:text-5xl lg:text-6xl" style={{ color: "#fff8e6" }}>
                <CountUp stat={s} run={statsInView} reduce={reduce} />
              </dd>
              <dd className="order-3 font-mono text-[10px] uppercase leading-relaxed tracking-wider text-white/35">{s.detail}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-10 font-mono text-[10px] uppercase leading-relaxed tracking-widest text-white/40">
          Housing prices are forecastable: one-year R² ≈ 0.5 (Case &amp; Shiller 1989) · Polymarket and Kalshi already list
          housing markets · Brier-scored forecasts, duels and parlays on every print
        </p>
      </section>
    </div>
  );
}
