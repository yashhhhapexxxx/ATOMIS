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
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#65726c", fontFamily: "var(--font-jetbrains)" },
      grid: { vertLines: { color: "#e5e8e0" }, horzLines: { color: "#e5e8e0" } },
      rightPriceScale: { borderColor: "#d9ddd3" },
      timeScale: { borderColor: "#d9ddd3" },
      autoSize: true,
    });
    const s = chart.addSeries(AreaSeries, {
      lineColor: up ? "#17865b" : "#cb4e4e", topColor: up ? "#17865b33" : "#cb4e4e33", bottomColor: "#f3f2ec00", lineWidth: 2,
    });
    s.setData(data.map((p) => ({ time: (Date.parse(p.d) / 1000) as UTCTimestamp, value: p.v })));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data, height]);
  return <div ref={el} style={{ height }} />;
}
