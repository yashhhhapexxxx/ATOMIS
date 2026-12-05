"use client";
import type { Tile } from "@/lib/data";

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "up" | "down" | "gold" }) {
  const c = tone === "up" ? "text-up" : tone === "down" ? "text-down" : tone === "gold" ? "text-gold" : "";
  return (
    <div className="card p-3 rise">
      <div className="text-[11px] uppercase tracking-wide text-muted">{label}</div>
      <div className={`text-xl font-bold num mt-0.5 ${c}`}>{value}</div>
      {sub && <div className="text-[11px] text-muted mt-0.5">{sub}</div>}
    </div>
  );
}

/** Long/short open interest as a split bar against the per-side cap. */
export function Bar({ long, short, cap }: { long: number; short: number; cap: number }) {
  const w = (v: number) => `${Math.min(100, (v / Math.max(1, cap)) * 100)}%`;
  return (
    <div className="flex h-2 w-full gap-0.5" aria-label={`long ${long} short ${short} cap ${cap}`}>
      <div className="flex-1 bg-bg rounded-l overflow-hidden flex justify-end"><div className="bg-up/80" style={{ width: w(long) }} /></div>
      <div className="flex-1 bg-bg rounded-r overflow-hidden"><div className="bg-down/80 h-full" style={{ width: w(short) }} /></div>
    </div>
  );
}

const SRC_LABEL: Record<string, string> = { zhvi: "Zillow", realtor: "Realtor.com", fhfa: "FHFA", zori: "Zillow rents", csushp: "Case-Shiller", dining: "FRED", lisbon: "Inside Airbnb", austin_stay: "Inside Airbnb" };

/** "3/3 sources" chip; hover shows each source and its file hash. */
export function SourceBadge({ t }: { t: Tile }) {
  const o = t.oracle;
  const title = Object.entries(t.source).map(([k, s]) => `${SRC_LABEL[k] ?? k}: ${s.attribution}\nsha256 ${s.sha256.slice(0, 16)}…`).join("\n\n");
  return (
    <span className="chip" title={title}>
      <span className={`h-1.5 w-1.5 rounded-full ${o?.independent_sources === 3 ? "bg-up" : "bg-gold"}`} />
      {o ? `${o.independent_sources}/3 sources` : `${Object.keys(t.source).length} source${Object.keys(t.source).length > 1 ? "s" : ""}`} ⓘ
    </span>
  );
}

export { SRC_LABEL };
