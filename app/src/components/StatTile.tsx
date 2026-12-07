"use client";
// Stat card for /markets, /predict and /earn: React Bits SpotlightCard (gold light) + CountUp.
import CountUp from "@/components/reactbits/CountUp";
import SpotlightCard from "@/components/reactbits/SpotlightCard";

export default function StatTile({ label, value, prefix = "", suffix = "", decimals = 0, compact = false, sub }: {
  label: string; value: number | null; prefix?: string; suffix?: string; decimals?: number; compact?: boolean; sub?: string;
}) {
  return (
    <SpotlightCard theme="light" spotlightColor="rgba(224,180,92,0.28)" className="rounded-[20px] p-5">
      <div className="text-[11px] font-semibold uppercase tracking-[1.4px] text-muted">{label}</div>
      <div className="num mt-2 text-3xl font-light tracking-[-0.03em]">
        {value == null ? "–" : <CountUp to={value} prefix={prefix} suffix={suffix} decimals={decimals} separator="," format={compact ? "compact" : "standard"} duration={1.4} />}
      </div>
      {sub && <div className="mt-1 text-[11px] text-muted">{sub}</div>}
    </SpotlightCard>
  );
}
