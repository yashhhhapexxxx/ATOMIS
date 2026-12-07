import Link from "next/link";
import { usd } from "@/lib/data";
import { pmStatus, question, type PmView } from "@/lib/pm";

/**
 * Market info card: dark body, metallic edge, gold/peach iridescent band, frosted inner panel.
 * Every value is real market data: category + city, round, question, status, chance, volume.
 */
export default function PmInfoCard({ m, category, city, now, href, compact = false }: {
  m: PmView; category: string; city: string; now: number; href?: string; compact?: boolean;
}) {
  const status = pmStatus(m, now);
  const chance = Math.round(m.pYes * 100);
  const inner = (
    <div className="relative overflow-hidden rounded-[15px] bg-[#2b2118] text-[#f8f1e7]" style={{ backgroundImage: "radial-gradient(120% 90% at 0% 0%, #4a3826 0%, #2b2118 55%, #1f1710 100%)" }}>
      {/* iridescent band: gold to peach to rose, no blue */}
      <div aria-hidden className="absolute inset-x-0 top-0 h-[46%] opacity-90" style={{ background: "linear-gradient(115deg, rgba(224,180,92,0.85) 0%, rgba(214,162,124,0.7) 28%, rgba(248,241,231,0.55) 45%, rgba(232,170,182,0.75) 66%, rgba(175,142,91,0.8) 100%)", filter: "blur(18px) saturate(1.2)" }} />
      <div aria-hidden className="absolute inset-x-0 top-0 h-[46%] mix-blend-soft-light" style={{ background: "repeating-linear-gradient(100deg, rgba(255,255,255,0.18) 0px, rgba(255,255,255,0) 14px, rgba(255,255,255,0.1) 28px)" }} />
      <div className="relative flex flex-col gap-3 p-5">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[2px] text-[#2b2118]/80">
          <span className="truncate">{category} · {city}</span>
          <span className="shrink-0">Round {m.roundTarget}</span>
        </div>
        {/* frosted inner panel */}
        <div className="rounded-[12px] border border-white/25 bg-white/15 p-4 backdrop-blur-md">
          <div className={`${compact ? "text-lg" : "text-2xl"} font-extrabold leading-snug text-[#fffaf2]`}>{question(m, city)}</div>
          <div className="mt-2 text-[10px] font-semibold uppercase tracking-[3px] text-[#f8f1e7]/75">{status}</div>
        </div>
        <div className="flex items-center justify-between text-sm font-bold tracking-wide">
          <span className={m.pYes >= 0.5 ? "text-[#f3d28a]" : "text-[#f3b7c0]"}>YES {chance}%</span>
          <span className="num text-[#f8f1e7]/85">{usd(m.volume)} VOL</span>
        </div>
      </div>
    </div>
  );
  const edge = "rounded-[18px] p-[1.5px] shadow-[0_18px_50px_-24px_rgba(138,106,56,0.7)]";
  const edgeStyle = { background: "linear-gradient(135deg, #f8f1e7 0%, #af8e5b 30%, #e8aab6 55%, #8a6a38 80%, #f8f1e7 100%)" };
  const body = <div className={edge} style={edgeStyle}>{inner}</div>;
  return href ? <Link href={href} className="block transition hover:-translate-y-0.5">{body}</Link> : body;
}
