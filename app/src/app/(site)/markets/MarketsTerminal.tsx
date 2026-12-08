"use client";
import { ArrowLeft, ArrowRight } from "@phosphor-icons/react";
// Trading terminal: market header, chart, ranked market list and trade panel on one screen.
// The pool (LP vault) is the counterparty, so the column an order-book exchange uses for depth
// lists every market instead, ranked by open interest (highest first).
import Link from "next/link";
import dynamic from "next/dynamic";
import { Fragment, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { bps, cityName, compact, fmtLevel, pct, useChain, useHistory, useTiles, usd, type LiveMarket, type Tile } from "@/lib/data";
import { usePmMarkets } from "@/lib/pm";
import { Bar, SourceBadge } from "@/components/ui";
import TradePanel, { Positions } from "@/components/TradePanel";
import { useSigner } from "@/lib/wallet";
import PmCard from "@/components/PmCard";
import MarketIcon from "@/components/MarketIcon";

const CandleChart = dynamic(() => import("@/components/CandleChart"), { ssr: false });

type Tab = "home" | "rent" | "other";
const isOther = (t: Tile) => t.kind === "macro" || t.id === "US-DINING";
const tabOf = (t: Tile): Tab => (isOther(t) ? "other" : t.kind === "rent" ? "rent" : "home");
const DEFAULT_ID = "MIAMI-HOME";

/** "Miami, FL homes" -> "Miami House"; "Miami, FL rents" -> "Miami Rent". */
export const marketName = (t: Tile) =>
  isOther(t) ? t.name.replace(/^US /, "US ").replace(/ \(CPI\)$/, "") : `${cityName(t).replace(/,.*$/, "")} ${t.kind === "rent" ? "Rent" : "House"}`;
const isPerp = (t: Tile) => (t.kind === "home" && !!t.yield_bps) || t.kind === "rent" || isOther(t);
const oiOf = (m?: LiveMarket) => (m ? m.oiLong + m.oiShort : 0);

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => { const i = setInterval(() => setNow(Date.now() / 1000), ms); return () => clearInterval(i); }, [ms]);
  return now;
}
const hms = (s: number) => {
  const v = Math.max(0, Math.floor(s));
  return `${String(Math.floor(v / 3600)).padStart(2, "0")}:${String(Math.floor((v % 3600) / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};

function HeaderStat({ label, value, tone, title }: { label: string; value: string; tone?: "up" | "down"; title?: string }) {
  return (
    <div className="min-w-[96px]" title={title}>
      <div className={`text-[11px] text-muted ${title ? "underline decoration-dotted underline-offset-2" : ""}`}>{label}</div>
      <div className={`num text-sm font-semibold mt-1 ${tone === "up" ? "text-up" : tone === "down" ? "text-down" : ""}`}>{value}</div>
    </div>
  );
}

export default function MarketsTerminal() {
  const tiles = useTiles();
  const chain = useChain();
  const pm = usePmMarkets();
  const s = useSigner();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const now = useNow();
  const [tabSel, setTab] = useState<Tab | null>(null);
  const [q, setQ] = useState("");
  const [view, setView] = useState<"chart" | "about">("chart");

  const all = useMemo(() => (tiles.data?.tiles ?? []).filter(isPerp), [tiles.data]);
  const id = params.get("m") ?? DEFAULT_ID;
  const t = all.find((x) => x.id === id) ?? all.find((x) => x.id === DEFAULT_ID) ?? all[0];
  // The list follows the selected market's group unless the user picked a tab.
  const tab: Tab = tabSel ?? (t ? tabOf(t) : "home");
  const group = tab === "other" ? "other" : "housing";
  const hist = useHistory(t?.id ?? DEFAULT_ID);

  // Ranked list: highest open interest first; ties (e.g. a fresh deploy with no trades) fall back to index value.
  const ranked = useMemo(() => {
    const ql = q.toLowerCase();
    return all
      .filter((x) => tabOf(x) === tab && (x.name.toLowerCase().includes(ql) || x.id.toLowerCase().includes(ql)))
      .map((x) => ({ t: x, live: chain.data?.live[x.id] }))
      .sort((a, b) => oiOf(b.live) - oiOf(a.live) || b.t.level - a.t.level);
  }, [all, tab, q, chain.data]);

  if (tiles.isLoading) return <p className="text-muted">Loading markets…</p>;
  if (tiles.isError || !t) return <p className="text-muted">{tiles.isError ? "Could not load the market list. Refresh to try again." : "No markets are listed yet."}</p>;

  const live = chain.data?.live[t.id];
  const feed = chain.data?.feeds[t.id];
  const city = cityName(t);
  const select = (next: string) => router.replace(`${path}?m=${encodeURIComponent(next)}`, { scroll: false });
  const switchGroup = (g: "housing" | "other") => {
    if (g === group) return;
    const first = all.filter((x) => (g === "other" ? isOther(x) : !isOther(x)))
      .sort((a, b) => oiOf(chain.data?.live[b.id]) - oiOf(chain.data?.live[a.id]) || b.level - a.level)[0];
    setTab(g === "other" ? "other" : "home");
    if (first) select(g === "housing" && all.some((x) => x.id === DEFAULT_ID) ? DEFAULT_ID : first.id);
  };
  const counts = { housing: all.filter((x) => !isOther(x)).length, other: all.filter(isOther).length };
  const cash = live?.usdcRateBps ?? (t.kind === "home" ? 380 : 0);
  const carry = t.yield_bps != null ? (t.yield_bps - cash) / 100 : null;
  const nextFunding = live ? live.lastFundingTs + live.intervalSecs - now : null;
  const skew = live && oiOf(live) > 0 ? ((live.oiLong - live.oiShort) / oiOf(live)) * 100 : 0;
  const h = hist.data ?? [];
  const pmMarkets = (pm.data ?? []).filter((m) => feed && m.feed === feed.feed && !m.resolved).slice(0, 4);

  return (
    <div className="space-y-3 -mt-2">
      {/* two product groups, always visible */}
      <nav className="grid grid-cols-2 gap-3" aria-label="Perp groups">
        {([
          ["housing", "Housing Perps", "Home values and rents in US cities · longs earn rent yield"],
          ["other", "Real-World Perps", "Prices across the US economy: gas, eggs, used cars, airfares, dining…"],
        ] as const).map(([g, title, sub]) => (
          <button key={g} onClick={() => switchGroup(g)} aria-pressed={group === g}
            className={`card text-left px-5 py-4 transition-colors ${group === g ? "ring-2 ring-accent bg-panel" : "opacity-70 hover:opacity-100"}`}>
            <div className="flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-extrabold tracking-tight">{title}</span>
              <span className="chip num">{counts[g]} markets</span>
            </div>
            <div className="text-xs sm:text-sm text-muted mt-1">{sub}</div>
          </button>
        ))}
      </nav>
      {/* header bar */}
      <section className="card px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3 pr-2">
          <MarketIcon t={t} size={40} />
          <div>
            <Link href="/markets" className="text-[11px] text-muted hover:text-text"><ArrowLeft size={14} className="inline-block align-[-2px]" aria-hidden /> All markets</Link>
            <div className="text-xl font-extrabold tracking-tight">{marketName(t)}</div>
            <div className="text-[11px] text-muted num">{t.id} · USDC perp</div>
          </div>
          {live && <span className="chip num text-accent">{live.maxLev}×</span>}
          {live?.paused && <span className="chip text-down">feed paused</span>}
        </div>
        <HeaderStat label="Mark" value={live ? usd(live.mark) : "–"} title="Index × (1 + skew premium). Trades fill here." />
        <HeaderStat label="Oracle" value={fmtLevel(t, live?.index ?? t.level)} title="Council-published Zillow value" />
        <HeaderStat label="1y change" value={pct(t.yoy_pct)} tone={(t.yoy_pct ?? 0) >= 0 ? "up" : "down"} />
        <HeaderStat label="Open interest" value={live ? usd(oiOf(live)) : "–"} />
        <HeaderStat label="Rent yield" value={bps(t.yield_bps)} />
        <HeaderStat label="Funding to longs / yr" value={live ? pct(live.longApr * 100) : carry == null ? "–" : pct(carry)}
          tone={(live ? live.longApr : carry ?? 0) >= 0 ? "up" : "down"} title={`Rent yield − ${(cash / 100).toFixed(2)}% cash rate, plus skew`} />
        <HeaderStat label="Next funding" value={nextFunding == null ? "–" : hms(nextFunding)} />
        <div className="ml-auto hidden xl:flex items-center gap-2"><SourceBadge t={t} /><span className="chip num">as of {t.as_of}</span></div>
      </section>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px_340px]">
        {/* chart / about */}
        <section className="card overflow-hidden">
          <div className="flex border-b border-line text-sm">
            {(["chart", "about"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)}
                className={`px-4 py-3 border-b-2 -mb-px ${view === v ? "border-accent font-semibold" : "border-transparent text-muted hover:text-text"}`}>
                {v === "chart" ? "Chart" : "About this market"}
              </button>
            ))}
            <span className="ml-auto self-center pr-4 text-[11px] text-muted num">{h.length ? `${h[0].d} → ${h[h.length - 1].d} · monthly` : ""}</span>
          </div>
          {view === "chart" ? (
            <div className="p-4">
              <CandleChart data={h} symbol={t.id} exchange={Object.values(t.source)[0]?.attribution.split(",")[0] ?? null} height={400}
                priceFmt={(v) => fmtLevel(t, v)}
                axisFmt={(v) => (t.unit === "USD" ? `$${compact(v)}` : v.toLocaleString("en-US", { maximumFractionDigits: v < 10 ? 3 : 1 }))} />
            </div>
          ) : (
            <div className="p-5 space-y-4 text-sm leading-relaxed">
              <p>
                <b>{marketName(t)}</b> tracks{" "}
                {isOther(t) ? <>{t.name} ({t.unit}), a monthly US government series</>
                  : t.kind === "rent" ? <>the typical monthly asking rent in {city}, from the Zillow Observed Rent Index (ZORI)</>
                  : <>the typical home value in {city}, from the Zillow Home Value Index (ZHVI)</>}
                . A council of 5 publishes each monthly print on-chain; 3 of 5 must agree, and a move over{" "}
                {((t.max_move_bps ?? (t.id === "US-DINING" ? 1000 : 500)) / 100).toFixed(0)}% pauses the feed.
              </p>
              <p>
                {t.kind !== "home"
                  ? "This index pays no yield, so funding comes only from skew: the crowded side pays the other side and the pool."
                  : `Longs earn the city's rent yield (${bps(t.yield_bps)}) minus the ${(cash / 100).toFixed(2)}% cash rate, paid as funding every period. Crowded sides pay a skew premium.`}{" "}
                Your counterparty is the LP vault, so there is no order book and no spread to cross.
              </p>
              <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 num">
                <dt className="text-muted">Latest print</dt><dd>{fmtLevel(t)} ({t.as_of})</dd>
                <dt className="text-muted">Month on month</dt><dd>{pct(t.mom_pct)}</dd>
                <dt className="text-muted">Oracle round</dt><dd>{feed?.round ?? "–"}</dd>
                <dt className="text-muted">Funding interval</dt><dd>{live ? `${(live.intervalSecs / 3600).toFixed(live.intervalSecs < 3600 ? 2 : 0)} h` : "–"}</dd>
                {Object.entries(t.source).map(([k, s]) => (
                  <Fragment key={k}><dt className="text-muted">Source ({k})</dt>
                    <dd className="truncate"><a className="text-accent hover:underline" href={s.url} target="_blank" rel="noreferrer">{s.attribution}</a> · sha256 {s.sha256.slice(0, 10)}…</dd></Fragment>
                ))}
              </dl>
            </div>
          )}
        </section>

        {/* ranked markets (the column an order book would take) */}
        <section className="card flex flex-col max-h-[520px] lg:max-h-none overflow-hidden">
          <div className="flex text-sm border-b border-line">
            {(group === "other" ? (["other"] as const) : (["home", "rent"] as const)).map((k) => (
              <button key={k} onClick={() => setTab(k)}
                className={`flex-1 py-3 border-b-2 -mb-px ${tab === k ? "border-accent font-semibold" : "border-transparent text-muted hover:text-text"}`}>
                {k === "home" ? "Homes" : k === "rent" ? "Rents" : "All real-world"}
              </button>
            ))}
          </div>
          <div className="p-2 border-b border-line">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search city…" aria-label="Search markets"
              className="w-full bg-bg border border-line rounded-lg px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-[22px_1fr_auto] gap-2 px-3 py-2 text-[11px] text-muted"><span>#</span><span>Market</span><span className="text-right">OI · 1y</span></div>
          <ol className="overflow-y-auto flex-1 lg:max-h-[440px]">
            {ranked.map(({ t: x, live: lm }, i) => (
              <li key={x.id}>
                <button onClick={() => select(x.id)}
                  className={`market-row w-full grid grid-cols-[22px_1fr_auto] gap-2 px-3 py-2 text-left text-sm ${x.id === t.id ? "bg-panel-2" : ""}`}>
                  <span className="text-muted num text-xs pt-1">{i + 1}</span>
                  <span className="min-w-0 flex items-center gap-2">
                    <MarketIcon t={x} size={22} />
                    <span className="min-w-0">
                    <span className="block font-medium truncate">{marketName(x)}</span>
                    <span className="block text-[11px] text-muted num">{fmtLevel(x)}</span>
                    </span>
                  </span>
                  <span className="text-right num">
                    <span className="block text-xs">{lm ? `$${compact(oiOf(lm))}` : "–"}</span>
                    <span className={`block text-[11px] ${(x.yoy_pct ?? 0) >= 0 ? "text-up" : "text-down"}`}>{pct(x.yoy_pct, 1)}</span>
                  </span>
                </button>
              </li>
            ))}
            {ranked.length === 0 && <li className="px-3 py-6 text-center text-muted text-sm">No markets match.</li>}
          </ol>
        </section>

        {/* trade */}
        <aside className="space-y-3">
          {live ? <TradePanel m={live} city={marketName(t)} /> : (
            <div className="card p-4 text-sm text-muted">This market is not on the connected cluster yet. Run the keepers bootstrap to open it.</div>
          )}
          {live && (
            <div className="card p-4 text-sm space-y-2 num">
              <div className="flex justify-between"><span className="text-muted">Long OI</span><span className="text-up">{usd(live.oiLong)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Short OI</span><span className="text-down">{usd(live.oiShort)}</span></div>
              <Bar long={live.oiLong} short={live.oiShort} cap={live.cap} />
              <div className="flex justify-between"><span className="text-muted">Skew</span><span>{skew >= 0 ? "+" : ""}{skew.toFixed(1)}% {skew > 0 ? "long" : skew < 0 ? "short" : ""}</span></div>
              <div className="flex justify-between"><span className="text-muted">Cap per side</span><span>{usd(live.cap)}</span></div>
            </div>
          )}
        </aside>
      </div>

      {/* bottom: positions + prediction markets on this city */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_640px]">
        <div className="space-y-3">
          {live ? <Positions m={live} city={marketName(t)} empty={<div className="card p-4 text-sm text-muted">{s ? "No open position here yet." : "Connect a wallet to see your positions here."}</div>} />
            : <div className="card p-4 text-sm text-muted">{chain.isError ? "Could not read this market from the chain." : chain.isLoading ? "Loading market…" : "This market is not live yet."}</div>}
        </div>
        <section className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-bold">Predict {isOther(t) ? marketName(t) : city.replace(/,.*$/, "")}&apos;s next print</h2>
            <Link href="/events" className="text-sm text-accent hover:underline">All predictions <ArrowRight size={14} className="inline-block align-[-2px]" aria-hidden /></Link>
          </div>
          {pm.isError ? <p className="text-sm text-muted">Could not load prediction markets from the chain.</p>
            : pmMarkets.length === 0 ? <p className="text-sm text-muted">No open prediction markets on this feed yet.</p>
            : <div className="grid sm:grid-cols-2 gap-3">{pmMarkets.map((m) => <PmCard key={m.key} m={m} city={city} unit={t.unit} />)}</div>}
        </section>
      </div>
    </div>
  );
}
