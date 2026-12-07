"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { bps, cityName, fmtLevel, pct, stateOf, useChain, useTiles, usd, type Tile } from "@/lib/data";
import { usePmMarkets } from "@/lib/pm";
import { Stat } from "@/components/ui";
import SpotlightCard from "@/components/SpotlightCard";

type Layer = "yoy" | "yield" | "oi";

export default function CityMap() {
  const tiles = useTiles();
  const chain = useChain();
  const pm = usePmMarkets();
  const [layer, setLayer] = useState<Layer>("yoy");
  const [hover, setHover] = useState<Tile | null>(null);

  const homes = useMemo(() => (tiles.data?.tiles ?? []).filter((t) => t.kind === "home" && t.id !== "US-HOME"), [tiles.data]);
  const others = useMemo(() => (tiles.data?.tiles ?? []).filter((t) => t.kind !== "home" || t.id === "US-HOME"), [tiles.data]);
  const byState = useMemo(() => {
    const g = new Map<string, Tile[]>();
    for (const t of homes) g.set(stateOf(t), [...(g.get(stateOf(t)) ?? []), t]);
    return [...g.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  }, [homes]);

  // next-print odds per feed → weather
  const odds = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of pm.data ?? []) if (!x.resolved && x.strikeBps === 0) m.set(x.feed, x.pYes);
    return m;
  }, [pm.data]);

  const maxOi = Math.max(1, ...Object.values(chain.data?.live ?? {}).map((l) => l.oiLong + l.oiShort));
  const color = (t: Tile) => {
    if (layer === "yield") { const y = ((t.yield_bps ?? 0) - 300) / 700; return `rgba(251,191,36,${0.15 + Math.max(0, Math.min(1, y)) * 0.85})`; }
    if (layer === "oi") { const l = chain.data?.live[t.id]; const v = l ? (l.oiLong + l.oiShort) / maxOi : 0; return `rgba(124,156,255,${0.12 + v * 0.88})`; }
    const v = Math.max(-1, Math.min(1, (t.yoy_pct ?? 0) / 8));
    return v >= 0 ? `rgba(52,211,153,${0.15 + v * 0.85})` : `rgba(251,113,133,${0.15 - v * 0.85})`;
  };
  const weather = (t: Tile) => {
    const f = chain.data?.feeds[t.id]; const p = f ? odds.get(f.feed) : undefined;
    return p == null ? "" : p >= 0.6 ? "☀" : p <= 0.4 ? "⛈" : "⛅";
  };

  const rising = homes.filter((t) => (t.yoy_pct ?? 0) > 0).length;
  const best = [...homes].sort((a, b) => (b.yield_bps ?? 0) - (a.yield_bps ?? 0))[0];
  const yields = homes.map((t) => t.yield_bps ?? 0).sort((a, b) => a - b);
  const medianYield = yields[Math.floor(yields.length / 2)] ?? 0;
  const positiveCarry = homes.filter((t) => (t.yield_bps ?? 0) > 400).length;

  return (
    <div className="space-y-6">
      <section className="rise grid lg:grid-cols-[1.3fr_1fr] gap-6 items-end py-4">
        <div>
          <div className="eyebrow mb-3">Real housing data · programmable markets</div>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.05]">
            Own the street <span className="text-gold">without buying the building.</span>
          </h1>
          <p className="text-muted mt-3 max-w-2xl">
            {homes.length + 1} housing perps on Solana, priced by a 3-source oracle and paying longs the real rental yield. Bet on every monthly
            print, hedge your own home in one click, and climb the leaderboard by being right, not by trading volume.
          </p>
          <div className="flex gap-3 mt-4">
            <Link href="/perps" className="btn bg-gold text-bg">Trade housing perps</Link>
            <Link href="/events" className="btn bg-panel-2">Bet on the next print</Link>
            <Link href="/shield" className="btn bg-panel-2">Protect my home</Link>
          </div>
        </div>
        <SpotlightCard className="grid grid-cols-2 gap-3 p-4 sm:p-5">
          <Stat label="Housing perps" value={String(homes.filter((t) => t.yield_bps).length)} sub="200 metros + US index" />
          <Stat label="Live print markets" value={String((pm.data ?? []).filter((m) => !m.resolved).length)} sub="mapped to their city feeds" />
          <Stat label="Cities rising YoY" value={`${rising} / ${homes.length}`} tone="up" sub="latest indexed home prints" />
          {best && <Stat label="Highest rent yield" value={bps(best.yield_bps)} tone="gold" sub={cityName(best)} />}
          <div className="col-span-2 flex items-center justify-between border-t border-line pt-3 text-xs text-muted"><span>Index data is published from public files</span><span className="chip">{chain.isSuccess ? "Chain connected" : "Index snapshot"}</span></div>
        </SpotlightCard>
      </section>

      <section className="grid sm:grid-cols-3 gap-3">
        {[{ n: "01 / EXPOSURE", h: "Trade the city, not a building", p: "Long and short 201 home-value markets with real rent yield in perp funding.", href: "/perps", action: "Explore housing perps" }, { n: "02 / EXPECTATIONS", h: "Price the next data print", p: "Browse every city threshold market, with outcomes tied to a specific oracle round.", href: "/events", action: "Open prediction markets" }, { n: "03 / EVIDENCE", h: "Follow the number to source", p: "Inspect the source files, feed rounds, hashes, and oracle status behind a tile.", href: "/council", action: "Review the oracle" }].map((item) => <Link href={item.href} key={item.n} className="card p-5 hover:border-accent transition-colors"><div className="eyebrow">{item.n}</div><h2 className="font-bold text-lg mt-3">{item.h}</h2><p className="text-sm text-muted mt-2 min-h-10">{item.p}</p><div className="text-sm text-up font-semibold mt-4">{item.action} ↗</div></Link>)}
      </section>

      <section className="surface-dark rounded-2xl p-5 sm:p-7 grid lg:grid-cols-[.8fr_1.2fr] gap-6 items-center">
        <div><div className="eyebrow text-white/70">Return anatomy</div><h2 className="text-2xl sm:text-3xl font-bold tracking-tight mt-2">Housing exposure, with the carry explained.</h2><p className="text-sm text-muted mt-2">A perp position combines index movement with a funding stream linked to rent yield, cash rates, and market skew. It is not a fixed or guaranteed APY.</p></div>
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-white/8 border border-white/12 p-4"><div className="text-xs text-muted">01 · Index movement</div><div className="font-bold mt-2">City home values</div><div className="text-xs text-muted mt-1">Oracle median sets the reference index.</div></div>
          <div className="rounded-xl bg-white/8 border border-white/12 p-4"><div className="text-xs text-muted">02 · Rental carry</div><div className="text-xl font-bold num text-white mt-2">{(medianYield / 100).toFixed(2)}%</div><div className="text-xs text-muted mt-1">Median gross yield · {positiveCarry} tiles exceed the 4% cash baseline.</div></div>
          <div className="rounded-xl bg-white/8 border border-white/12 p-4"><div className="text-xs text-muted">03 · Funding balance</div><div className="font-bold mt-2">Rent − cash ± skew</div><div className="text-xs text-muted mt-1">Cranked every market interval; open positions carry liquidation risk.</div></div>
        </div>
      </section>

      <section className="card p-4">
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <h2 className="font-bold">The city</h2>
          <div className="flex gap-1 text-sm" role="radiogroup" aria-label="Map layer">
            {([["yoy", "Price change"], ["yield", "Rent yield"], ["oi", "Open interest"]] as const).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={layer === k} onClick={() => setLayer(k)}
                className={`px-3 py-1 rounded-lg ${layer === k ? "bg-panel-2 text-text" : "text-muted"}`}>{l}</button>
            ))}
          </div>
          <span className="text-xs text-muted">☀ odds say up · ⛈ odds say down (pm-AMM, next print)</span>
          <div className="ml-auto text-sm min-h-10 text-right">
            {hover ? (
              <div className="num">
                <b>{cityName(hover)}</b> · {fmtLevel(hover)} · <span className={(hover.yoy_pct ?? 0) >= 0 ? "text-up" : "text-down"}>{pct(hover.yoy_pct)} YoY</span> · rent <span className="text-gold">{bps(hover.yield_bps)}</span>
                {chain.data?.live[hover.id] && <> · OI {usd(chain.data.live[hover.id].oiLong + chain.data.live[hover.id].oiShort)}</>}
              </div>
            ) : <span className="text-muted">Hover a block · click to trade</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-3">
          {byState.map(([st, ts]) => (
            <div key={st}>
              <div className="text-[10px] text-muted mb-1 num">{st}</div>
              <div className="flex flex-wrap gap-1 max-w-[220px]">
                {ts.map((t) => (
                  <Link key={t.id} href={`/tile/${encodeURIComponent(t.id)}`} aria-label={`${cityName(t)} ${pct(t.yoy_pct)} year on year`}
                    onMouseEnter={() => setHover(t)} onFocus={() => setHover(t)}
                    className="relative grid place-items-center rounded-md text-[9px] font-bold text-bg/80 transition-transform hover:scale-125 hover:z-10"
                    style={{ width: 26 + Math.min(14, 40 / Math.max(1, t.size_rank ?? 40) * 6), height: 26 + Math.min(14, 40 / Math.max(1, t.size_rank ?? 40) * 6),
                      background: color(t), boxShadow: `0 0 ${chain.data?.live[t.id] ? 6 + ((chain.data.live[t.id].oiLong + chain.data.live[t.id].oiShort) / maxOi) * 18 : 0}px ${color(t)}` }}>
                    <span aria-hidden>{weather(t) || ((t.yoy_pct ?? 0) >= 0 ? "▲" : "▼")}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-bold mb-2">Beyond homes: every property type</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {others.map((t) => (
            <Link key={t.id} href={`/tile/${encodeURIComponent(t.id)}`} className="card p-3 hover:border-accent">
              <div className="text-[11px] uppercase text-muted">{t.kind === "rent" ? "rents" : t.kind === "stay" ? "short stays (Airbnb)" : t.kind === "restaurant" ? "restaurants" : "national homes"}</div>
              <div className="font-semibold">{t.name}</div>
              <div className="num text-sm">{fmtLevel(t)}</div>
              <div className="text-xs text-muted num">{t.yoy_pct != null ? `${pct(t.yoy_pct)} YoY` : t.demand_proxy_pct != null ? `${t.listings?.toLocaleString()} listings · ${t.demand_proxy_pct}% nights unavailable` : t.as_of}</div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
