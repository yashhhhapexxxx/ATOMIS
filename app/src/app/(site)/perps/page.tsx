"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { bps, cityName, compact, fmtLevel, pct, useChain, useTiles, usd, type LiveMarket, type Tile } from "@/lib/data";
import { Stat, SourceBadge, Bar } from "@/components/ui";

type SortKey = "rank" | "yield" | "carry" | "yoy" | "oi" | "name";
const USDC_RATE_BPS = 400; // default market param; the live value from chain overrides it per market

export default function PerpsDesk() {
  const tiles = useTiles();
  const chain = useChain();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("rank");

  const rows = useMemo(() => {
    const perps = (tiles.data?.tiles ?? []).filter((t) => t.kind === "home" && t.yield_bps);
    return perps.map((t) => {
      const live = chain.data?.live[t.id];
      const carry = (t.yield_bps! - (live?.usdcRateBps ?? USDC_RATE_BPS)) / 100;
      return { t, live, carry, oi: (live?.oiLong ?? 0) + (live?.oiShort ?? 0) };
    });
  }, [tiles.data, chain.data]);

  const shown = useMemo(() => {
    const f = rows.filter(({ t }) => t.name.toLowerCase().includes(q.toLowerCase()) || t.id.toLowerCase().includes(q.toLowerCase()));
    const by: Record<SortKey, (r: (typeof rows)[0]) => number | string> = {
      rank: (r) => r.t.size_rank ?? (r.t.id === "US-HOME" ? 0 : 9999), yield: (r) => -(r.t.yield_bps ?? 0), carry: (r) => -r.carry,
      yoy: (r) => -(r.t.yoy_pct ?? 0), oi: (r) => -r.oi, name: (r) => r.t.name,
    };
    return [...f].sort((a, b) => (by[sort](a) < by[sort](b) ? -1 : by[sort](a) > by[sort](b) ? 1 : 0));
  }, [rows, q, sort]);

  const stats = useMemo(() => {
    const y = rows.map((r) => r.t.yield_bps!).sort((a, b) => a - b);
    const three = rows.filter((r) => r.t.oracle?.independent_sources === 3).length;
    return {
      n: rows.length, medYield: y[Math.floor(y.length / 2)] ?? 0, positiveCarry: rows.filter((r) => r.carry > 0).length,
      three, rising: rows.filter((r) => (r.t.yoy_pct ?? 0) > 0).length,
      oi: rows.reduce((s, r) => s + r.oi, 0), liveMarkets: Object.keys(chain.data?.live ?? {}).length,
    };
  }, [rows, chain.data]);

  return (
    <div className="space-y-6">
      <section className="rise">
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">Housing perps that <span className="text-gold">pay rent</span></h1>
        <p className="text-muted mt-2 max-w-3xl">
          {stats.n} US housing markets. Each perp tracks the median of three independent price sources (Zillow, Realtor.com, FHFA),
          and funding pays longs the city&apos;s real rental yield minus the USDC cash rate, so a long behaves like owning the home with
          only margin down.
        </p>
      </section>

      <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        <Stat label="Housing perps" value={String(stats.n)} sub={`${stats.liveMarkets} live on chain`} />
        <Stat label="3-source oracle" value={`${stats.three}/${stats.n}`} sub="Zillow · Realtor.com · FHFA" />
        <Stat label="Median rent yield" value={bps(stats.medYield)} sub="ZORI×12 ÷ ZHVI" />
        <Stat label="Longs earn net carry" value={`${stats.positiveCarry}/${stats.n}`} sub="yield > 4% cash rate" />
        <Stat label="Prices rising YoY" value={`${stats.rising}/${stats.n}`} sub="Zillow, Oct 2026" />
        <Stat label="Open interest" value={usd(stats.oi)} sub="long + short, all perps" />
        <Stat label="Max leverage" value="5×" sub="partial liquidation in 25% steps" />
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-3 border-b border-line">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a city or state (e.g. Miami, TX)…"
            className="bg-bg border border-line rounded-lg px-3 py-2 text-sm w-72" aria-label="Search housing perps" />
          <label className="text-sm text-muted flex items-center gap-2">Sort
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="bg-bg border border-line rounded-lg px-2 py-1.5">
              <option value="rank">City size</option><option value="yield">Rent yield</option><option value="carry">Net carry to longs</option>
              <option value="yoy">Price change YoY</option><option value="oi">Open interest</option><option value="name">Name</option>
            </select>
          </label>
          {chain.isError && <span className="chip text-down">chain offline: showing indexer data only</span>}
          <span className="ml-auto text-xs text-muted">{shown.length} markets</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted text-xs uppercase tracking-wide">
              <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-left [&>th]:font-medium">
                <th>#</th><th>Market</th><th className="text-right!">Index (3-source median)</th><th className="text-right!">YoY</th>
                <th className="text-right!">Rent yield</th><th className="text-right!">Net carry to longs</th><th className="text-right!">Funding / period</th>
                <th>Long vs short OI</th><th>Oracle</th><th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ t, live, carry }, i) => <Row key={t.id} i={i} t={t} live={live} carry={carry} />)}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Row({ t, live, carry, i }: { t: Tile; live?: LiveMarket; carry: number; i: number }) {
  const up = (t.yoy_pct ?? 0) >= 0;
  return (
    <tr className="border-t border-line hover:bg-panel-2/60 [&>td]:px-3 [&>td]:py-2.5">
      <td className="text-muted num">{t.size_rank ?? (t.id === "US-HOME" ? "US" : i + 1)}</td>
      <td>
        <Link href={`/tile/${encodeURIComponent(t.id)}`} className="font-semibold hover:text-accent">{cityName(t)}</Link>
        <div className="text-xs text-muted num">{t.id}{live?.paused && <span className="text-down"> · paused</span>}</div>
      </td>
      <td className="text-right num">{fmtLevel(t)}<div className="text-xs text-muted">as of {t.as_of}</div></td>
      <td className={`text-right num ${up ? "text-up" : "text-down"}`}>{up ? "▲" : "▼"} {pct(t.yoy_pct)}</td>
      <td className="text-right num text-gold">{bps(t.yield_bps)}</td>
      <td className={`text-right num ${carry >= 0 ? "text-up" : "text-down"}`}>{carry >= 0 ? "+" : ""}{carry.toFixed(2)}%/yr</td>
      <td className="text-right num">
        {live ? <span className={live.fundingPerPeriod <= 0 ? "text-up" : "text-down"} title="negative = longs receive">
          {(live.fundingPerPeriod * 100).toFixed(4)}%</span> : <span className="text-muted">–</span>}
      </td>
      <td className="min-w-40">{live ? <Bar long={live.oiLong} short={live.oiShort} cap={live.cap} /> : <span className="text-muted text-xs">not on chain yet</span>}
        {live && <div className="text-[11px] text-muted num">{compact(live.oiLong)} / {compact(live.oiShort)} · cap {compact(live.cap)}/side</div>}</td>
      <td><SourceBadge t={t} /></td>
      <td><Link href={`/tile/${encodeURIComponent(t.id)}`} className="btn bg-accent/15 text-accent text-xs">Trade</Link></td>
    </tr>
  );
}
