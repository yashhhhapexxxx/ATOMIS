"use client";
/* CandleChart: adapted from the user's 21st.dev candle chart for real index data.
 * Differences from the original:
 *  - takes the real monthly history (HistPoint[]) instead of a seeded random walk;
 *  - one candle per print: open = previous print, close = this print. Zillow and FRED publish one
 *    number a month, so high/low equal open/close (no invented wicks);
 *  - no volume pane: these indices have no traded volume, and a fake strip would mislead;
 *  - colours and ink come from the site theme (--up, --down, --text, --panel);
 *  - timeframes are 1M / 6M / 1Y / 5Y / 10Y / All in months. Zillow publishes one print a month, so each candle
 *    is one month: 1M is the latest candle, 6M the last six. There is no daily data, so there is no 15-day view. */
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { HistPoint } from "@/lib/data";

const EASE = [0.16, 1, 0.3, 1] as const;
const UP = "var(--up, var(--up))";
const DOWN = "var(--down, var(--down))";
const INK = (pct: number) => `color-mix(in srgb, var(--text) ${pct}%, transparent)`;

interface Candle { o: number; h: number; l: number; c: number; t: number }

const TIMEFRAMES = ["1M", "6M", "1Y", "5Y", "10Y", "All"] as const;
type TF = (typeof TIMEFRAMES)[number];
// monthly data: 15D and 1M are the last two prints (the last print vs the one before it)
const TF_COUNT: Record<TF, number> = { "1M": 1, "6M": 6, "1Y": 12, "5Y": 60, "10Y": 120, All: Infinity };
const MIN_VISIBLE = 6;
const Y_SCALE_MIN = 0.4;
const Y_SCALE_MAX = 1.6;
const AXIS_W = 64;

const fmtMonth = (t: number) => new Date(t).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
const fmtStamp = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export type CandleChartProps = {
  data: HistPoint[];
  symbol: string;
  exchange?: string | null;
  priceFmt: (n: number) => string;
  axisFmt?: (n: number) => string;
  kind?: "candles" | "line";
  height?: number;
  className?: string;
};

export default function CandleChart({ data, symbol, exchange = null, priceFmt, axisFmt = priceFmt, kind: kind0 = "candles", height = 380, className }: CandleChartProps) {
  const reduced = useReducedMotion();
  const [kind, setKind] = useState(kind0);
  const [timeframe, setTimeframe] = useState<TF>("5Y");
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const axisZoneRef = useRef<HTMLDivElement>(null);
  const dateAxisRef = useRef<HTMLDivElement>(null);
  const yDrag = useRef<{ startY: number; startS: number } | null>(null);
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 640, h: height });
  const [yScale, setYScale] = useState(1);

  // 1 viewBox unit = 1 px, so the axis type keeps its size however wide the pane is
  useEffect(() => {
    const el = plotRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setBox({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const candles = useMemo<Candle[]>(() => data.map((p, i) => {
    const o = i === 0 ? p.v : data[i - 1].v;
    return { o, c: p.v, h: Math.max(o, p.v), l: Math.min(o, p.v), t: Date.parse(p.d) };
  }), [data]);
  const n = candles.length;
  const [visible, setVisible] = useState(TF_COUNT["5Y"]);
  const view = useMemo(() => candles.slice(Math.max(0, n - Math.min(visible, n))), [candles, n, visible]);
  const vn = view.length;

  useEffect(() => {
    const axis = axisZoneRef.current, dates = dateAxisRef.current;
    const onAxis = (e: WheelEvent) => { e.preventDefault(); setYScale((s) => Math.max(Y_SCALE_MIN, Math.min(Y_SCALE_MAX, s * Math.exp(e.deltaY * 0.0016)))); };
    const onDates = (e: WheelEvent) => {
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      setHover(null);
      setVisible((v) => Math.round(Math.max(MIN_VISIBLE, Math.min(n, (Number.isFinite(v) ? v : n) + d * 0.12))));
    };
    axis?.addEventListener("wheel", onAxis, { passive: false });
    dates?.addEventListener("wheel", onDates, { passive: false });
    return () => { axis?.removeEventListener("wheel", onAxis); dates?.removeEventListener("wheel", onDates); };
  }, [n]);

  if (vn === 0) return <div className="grid place-items-center text-muted text-sm" style={{ height }}>No history for this market</div>;

  const VW = Math.max(240, box.w);
  const VH = Math.max(160, box.h);
  const plotW = VW - AXIS_W;
  const slot = plotW / vn;
  const bodyW = Math.max(1, slot * 0.58);
  const xMid = (i: number) => i * slot + slot / 2;

  const active = view[Math.min(hover ?? vn - 1, vn - 1)];
  const chg = active.c - active.o;
  const chgPct = active.o ? (chg / active.o) * 100 : 0;
  const up = chg >= 0;
  const totalPct = view[0].o ? ((view[vn - 1].c - view[0].o) / view[0].o) * 100 : 0;
  const totalUp = totalPct >= 0;

  // banded axis around the visible candles; the wheel zooms around the band's centre
  const maxHigh = Math.max(...view.map((k) => k.h));
  const minLow = Math.min(...view.map((k) => k.l));
  const mid0 = (maxHigh + minLow) / 2;
  const half = Math.max(((maxHigh - minLow) / 2) * 1.08, Math.abs(mid0) * 0.01) * yScale;
  const top = mid0 + half, floor = mid0 - half;
  const yPrice = (v: number) => (1 - (v - floor) / (top - floor || 1)) * VH;
  const ticks = [top - half * 0.08, mid0 + half / 3, mid0 - half / 3, floor + half * 0.08];
  const dateLabels = Array.from({ length: 6 }, (_, i) => view[Math.min(vn - 1, Math.floor((i * vn) / 6))]);
  const tipLeft = hover !== null && hover > vn / 2;

  const onMove = (e: React.PointerEvent) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((e.clientX - r.left) / r.width) * VW;
    setHover(Math.max(0, Math.min(vn - 1, Math.floor(px / slot))));
  };

  return (
    <div className={`flex w-full flex-col ${className ?? ""}`}>
      {/* header: symbol + last print + change over the window / timeframe and style switches */}
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] tracking-[0.1em] text-muted">{symbol}</span>
            {exchange && <span className="text-[10px] tracking-[0.1em] text-muted/60">· {exchange}</span>}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="num text-[clamp(28px,3vw,40px)] font-medium tracking-[-0.02em] leading-none">{priceFmt(view[vn - 1].c)}</span>
            <span className="num text-xs" style={{ color: totalUp ? UP : DOWN }}>{totalUp ? "+" : "−"}{Math.abs(totalPct).toFixed(2)}%</span>
            <span className="text-[11px] text-muted">over {vn} months</span>
          </div>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-line p-1">
            {(["candles", "line"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                className={`rounded-full px-3 py-1 text-[11px] ${kind === k ? "bg-panel-2 text-text" : "text-muted hover:text-text"}`}>
                {k === "candles" ? "Candles" : "Line"}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 rounded-full border border-line p-1">
            {TIMEFRAMES.map((tf) => {
              const on = tf === timeframe;
              return (
                <button key={tf} type="button" aria-pressed={on}
                  onClick={() => { setTimeframe(tf); setVisible(TF_COUNT[tf]); setHover(null); setYScale(1); }}
                  className={`relative rounded-full px-3 py-1 text-[11px] tracking-[0.06em] transition-colors ${on ? "text-text" : "text-muted hover:text-text"}`}>
                  {on && (
                    <motion.span layoutId={`cc-tf-${symbol}`} className="absolute inset-0 rounded-full bg-panel-2"
                      transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }} />
                  )}
                  <span className="relative">{tf}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div ref={plotRef} className="relative mt-3" style={{ height }}>
        <svg ref={svgRef} viewBox={`0 0 ${VW} ${VH}`} className="h-full w-full touch-none"
          onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`${symbol} monthly price chart`}>
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={0} x2={plotW} y1={yPrice(t)} y2={yPrice(t)} stroke={INK(7)} strokeWidth="1" />
              <text x={VW - 4} y={Math.max(10, Math.min(VH - 3, yPrice(t) + 3))} textAnchor="end" fill={INK(45)} className="num" style={{ fontSize: 10 }}>{axisFmt(t)}</text>
            </g>
          ))}
          <line x1={0} x2={plotW} y1={yPrice(view[vn - 1].c)} y2={yPrice(view[vn - 1].c)} stroke={totalUp ? UP : DOWN} strokeOpacity="0.45" strokeDasharray="2 4" strokeWidth="1" />

          <motion.g key={`${kind}-${vn}`} initial={reduced ? undefined : { opacity: 0 }} animate={{ opacity: 1 }}
            transition={reduced ? { duration: 0 } : { duration: 0.6, ease: EASE }}>
            {kind === "line" ? (
              <>
                <path d={view.map((k, i) => `${i ? "L" : "M"}${xMid(i).toFixed(1)} ${yPrice(k.c).toFixed(1)}`).join(" ")}
                  fill="none" stroke={totalUp ? UP : DOWN} strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
                <path d={`${view.map((k, i) => `${i ? "L" : "M"}${xMid(i).toFixed(1)} ${yPrice(k.c).toFixed(1)}`).join(" ")} L${xMid(vn - 1).toFixed(1)} ${VH} L${xMid(0).toFixed(1)} ${VH} Z`}
                  fill={totalUp ? UP : DOWN} opacity={0.08} />
              </>
            ) : view.map((k, i) => {
              const color = k.c >= k.o ? UP : DOWN;
              const y0 = yPrice(Math.max(k.o, k.c)), y1 = yPrice(Math.min(k.o, k.c));
              return (
                <g key={k.t} style={{ opacity: hover !== null && hover !== i ? 0.45 : 1 }}>
                  <rect x={xMid(i) - bodyW / 2} y={y0} width={bodyW} height={Math.max(1, y1 - y0)} fill={color} rx={Math.min(1.5, bodyW / 4)} />
                </g>
              );
            })}
          </motion.g>

          {hover !== null && (
            <g pointerEvents="none">
              <line x1={xMid(hover)} x2={xMid(hover)} y1={0} y2={VH} stroke={INK(22)} strokeWidth="1" />
              <line x1={0} x2={plotW} y1={yPrice(active.c)} y2={yPrice(active.c)} stroke={INK(16)} strokeDasharray="3 3" strokeWidth="1" />
              <circle cx={xMid(hover)} cy={yPrice(active.c)} r={3.5} fill={up ? UP : DOWN} stroke="var(--panel)" strokeWidth={1.5} />
              <g transform={`translate(${plotW + 2}, ${Math.max(9, Math.min(VH - 9, yPrice(active.c))) - 9})`}>
                <rect x={0} y={0} width={AXIS_W - 4} height={18} rx={4} fill="var(--panel)" stroke={up ? UP : DOWN} strokeOpacity={0.8} />
                <text x={(AXIS_W - 4) / 2} y={12.5} textAnchor="middle" fontSize={10} fontWeight={600} fill={up ? UP : DOWN} className="num">{axisFmt(active.c)}</text>
              </g>
            </g>
          )}
        </svg>

        {/* price axis: wheel or drag vertically to zoom the price scale */}
        <div ref={axisZoneRef} aria-hidden className="absolute inset-y-0 right-0 z-[5] cursor-ns-resize touch-none select-none"
          style={{ width: `${(AXIS_W / VW) * 100}%` }}
          onPointerDown={(e) => { yDrag.current = { startY: e.clientY, startS: yScale }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
          onPointerMove={(e) => {
            const d = yDrag.current;
            if (!d) return;
            const h = svgRef.current?.getBoundingClientRect().height || 300;
            setYScale(Math.max(Y_SCALE_MIN, Math.min(Y_SCALE_MAX, d.startS * Math.exp(((e.clientY - d.startY) / h) * 2.2))));
          }}
          onPointerUp={() => (yDrag.current = null)} onPointerCancel={() => (yDrag.current = null)}
          onDoubleClick={() => setYScale(1)} />

        {hover !== null && (
          <div role="status"
            className="card pointer-events-none absolute top-1 z-10 min-w-[150px] px-3 py-3"
            style={{ left: `${(xMid(hover) / VW) * 100}%`, transform: tipLeft ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}>
            <div className="text-[10px] text-muted">{fmtStamp(active.t)} print</div>
            <div className="mt-2 flex flex-col gap-1">
              {([["Previous", active.o], ["This print", active.c]] as const).map(([label, v]) => (
                <div key={label} className="flex items-center justify-between gap-4">
                  <span className="text-[10px] text-muted">{label}</span>
                  <span className="num text-xs">{priceFmt(v)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-4">
                <span className="text-[10px] text-muted">Change</span>
                <span className="num text-xs" style={{ color: up ? UP : DOWN }}>{up ? "+" : "−"}{Math.abs(chgPct).toFixed(2)}%</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* date axis: scroll here to show more or fewer months */}
      <div ref={dateAxisRef} className="mt-2 flex shrink-0 cursor-ew-resize touch-none select-none justify-between border-t border-line pt-2"
        style={{ paddingRight: AXIS_W }}>
        {dateLabels.map((k, i) => <span key={i} className="num text-[10px] text-muted">{fmtMonth(k.t)}</span>)}
      </div>
    </div>
  );
}
