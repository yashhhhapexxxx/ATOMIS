"use client";
import { useEffect, useRef } from "react";
import { AreaSeries, ColorType, createChart, type UTCTimestamp } from "lightweight-charts";
import type { HistPoint } from "@/lib/data";

/** Full real monthly history of a tile (indexer series). */
export default function PriceChart({ data, height = 280 }: { data: HistPoint[]; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current || data.length === 0) return;
    const up = data[data.length - 1].v >= data[0].v;
    const chart = createChart(el.current, {
      height,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8f9bb8", fontFamily: "var(--font-jetbrains)" },
      grid: { vertLines: { color: "#1b2544" }, horzLines: { color: "#1b2544" } },
      rightPriceScale: { borderColor: "#24304f" },
      timeScale: { borderColor: "#24304f" },
      autoSize: true,
    });
    const s = chart.addSeries(AreaSeries, {
      lineColor: up ? "#34d399" : "#fb7185", topColor: up ? "#34d39955" : "#fb718555", bottomColor: "#0b102000", lineWidth: 2,
    });
    s.setData(data.map((p) => ({ time: (Date.parse(p.d) / 1000) as UTCTimestamp, value: p.v })));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data, height]);
  return <div ref={el} style={{ height }} />;
}
