"use client";
import Link from "next/link";
import { use } from "react";
import dynamic from "next/dynamic";
import { bps, cityName, fmtLevel, pct, useChain, useHistory, useTiles, usd } from "@/lib/data";
import { usePmMarkets } from "@/lib/pm";
import { Stat, SourceBadge } from "@/components/ui";
import OraclePanel from "@/components/OraclePanel";
import TradePanel, { Positions } from "@/components/TradePanel";
import PmCard from "@/components/PmCard";

const PriceChart = dynamic(() => import("@/components/PriceChart"), { ssr: false });

export default function TilePage({ params }: PageProps<"/tile/[id]">) {
  const { id: raw } = use(params);
  const id = decodeURIComponent(raw);
  const tiles = useTiles();
  const hist = useHistory(id);
  const chain = useChain();
  const pm = usePmMarkets();
  const t = tiles.data?.tiles.find((x) => x.id === id);
  if (tiles.isLoading) return <p className="text-muted">Loading…</p>;
  if (!t) return <p>Unknown market {id}. <Link className="text-accent" href="/perps">Back to all perps</Link></p>;

  const live = chain.data?.live[id];
  const feed = chain.data?.feeds[id];
  const city = cityName(t);
  const markets = (pm.data ?? []).filter((m) => feed && m.feed === feed.feed).sort((a, b) => b.roundTarget - a.roundTarget || a.strikeBps - b.strikeBps);
  const h = hist.data ?? [];
  const peak = h.reduce((mx, p) => Math.max(mx, p.v), 0);
  const fromPeak = peak ? (t.level / peak - 1) * 100 : null;
  const tenY = h.length > 120 ? (h[h.length - 1].v / h[h.length - 121].v - 1) * 100 : null;
  const carry = t.yield_bps != null ? (t.yield_bps - (live?.usdcRateBps ?? 400)) / 100 : null;

  return (
    <div className="space-y-5">
      <div className="text-sm text-muted"><Link href="/perps" className="hover:text-text">Housing Perps</Link> / {t.id}</div>
      <header className="flex flex-wrap items-end gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">{city}</h1>
          <div className="flex gap-2 mt-1 items-center"><span className="chip num">{t.id}</span><SourceBadge t={t} />
            {t.size_rank != null && <span className="chip">#{t.size_rank} US metro by size</span>}</div>
        </div>
        <div className="ml-auto text-right">
          <div className="text-3xl font-bold num">{fmtLevel(t)}</div>
          <div className={`num ${(t.yoy_pct ?? 0) >= 0 ? "text-up" : "text-down"}`}>{(t.yoy_pct ?? 0) >= 0 ? "▲" : "▼"} {pct(t.yoy_pct)} YoY · {pct(t.mom_pct)} MoM</div>
        </div>
      </header>

      <section className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <Stat label="Rent yield" value={bps(t.yield_bps)} tone="gold" sub="Zillow rent × 12 ÷ value" />
        <Stat label="Net carry to longs" value={carry == null ? "–" : `${carry >= 0 ? "+" : ""}${carry.toFixed(2)}%/yr`} tone={carry != null && carry >= 0 ? "up" : "down"} sub="rent yield − 4% USDC rate" />
        <Stat label="Mark price" value={live ? usd(live.mark) : "–"} sub="index × (1 + skew premium)" />
        <Stat label="Funding / period" value={live ? `${(live.fundingPerPeriod * 100).toFixed(4)}%` : "–"} sub="negative = longs receive" />
        <Stat label="From all-time high" value={fromPeak == null ? "–" : pct(fromPeak)} tone={fromPeak != null && fromPeak < -1 ? "down" : undefined} sub={`peak ${peak ? usd(peak) : "–"}`} />
        <Stat label="10-year change" value={tenY == null ? "–" : pct(tenY, 1)} tone={tenY != null && tenY >= 0 ? "up" : "down"} sub={`${h.length} months of real data`} />
      </section>

      <div className="grid lg:grid-cols-[1fr_360px] gap-5">
        <div className="space-y-5">
          <div className="card p-3">
            <div className="flex justify-between text-sm text-muted px-1 pb-2"><span>Monthly history ({h[0]?.d} → {h[h.length - 1]?.d})</span><span>source: Zillow ZHVI (seasonally adjusted)</span></div>
            {h.length > 0 ? <PriceChart data={h} /> : <div className="h-[280px] grid place-items-center text-muted">no history</div>}
          </div>
          {live && <Positions m={live} city={city} />}
          <OraclePanel t={t} feed={feed} />
          <section className="space-y-3">
            <h2 className="text-lg font-bold">Prediction markets on {city}&apos;s next print</h2>
            {markets.length === 0 ? <p className="text-muted text-sm">No open markets yet: the keepers create two for every tile each round.</p>
              : <div className="grid md:grid-cols-2 gap-3">{markets.slice(0, 4).map((m) => <PmCard key={m.key} m={m} city={city} />)}</div>}
          </section>
        </div>
        <aside className="space-y-4">
          {live ? <TradePanel m={live} city={city} /> : (
            <div className="card p-4 text-sm text-muted">{t.yield_bps ? "This perp is not on the connected cluster yet (run bootstrap)." : "No perp for this tile: it has no rental yield. It still has prediction markets and the Guess the Price game."}</div>
          )}
          {live && (
            <div className="card p-4 text-sm space-y-1 num">
              <div className="flex justify-between"><span className="text-muted">Open interest long</span><span className="text-up">{usd(live.oiLong)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Open interest short</span><span className="text-down">{usd(live.oiShort)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Cap per side</span><span>{usd(live.cap)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Funding every</span><span>{(live.intervalSecs / 3600).toFixed(live.intervalSecs < 3600 ? 2 : 0)} h</span></div>
              <div className="flex justify-between"><span className="text-muted">Oracle round</span><span>{live.round}</span></div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
