"use client";
import { ArrowLeft, ArrowRight, CaretDown, MagnifyingGlass } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
// Trading terminal: market header, chart, ranked market list and trade panel on one screen.
// The pool (LP vault) is the counterparty, so the column an order-book exchange uses for depth
// lists every market instead, ranked by open interest (highest first).
import Link from "next/link";
import dynamic from "next/dynamic";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { bps, cityName, compact, fmtLevel, pct, useChain, useHistory, useTiles, usd, type LiveMarket, type Tile } from "@/lib/data";
import { usePmMarkets } from "@/lib/pm";
import { Bar, SourceBadge } from "@/components/ui";
import TradePanel, { Positions } from "@/components/TradePanel";
import { useSigner } from "@/lib/wallet";
import PmCard from "@/components/PmCard";
import MarketIcon from "@/components/MarketIcon";
import { PerpPrintBanner } from "@/components/PrintBanners";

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
    <div className="mt-stat" title={title}>
      <div className={`mt-stat-l ${title ? "has-tip" : ""}`}>{label}</div>
      <div className={`mt-stat-v num ${tone === "up" ? "text-up" : tone === "down" ? "text-down" : ""}`}>{value}</div>
    </div>
  );
}

// Market switcher (Hyperliquid-style): the market name is the button; it opens a searchable list
// grouped Housing / Real-world, ranked by open interest. Escape or a click outside closes it.
function Picker({ open, setOpen, children, label }: { open: boolean; setOpen: (v: boolean) => void; children: React.ReactNode; label: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const d = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("keydown", k); addEventListener("pointerdown", d);
    return () => { removeEventListener("keydown", k); removeEventListener("pointerdown", d); };
  }, [open, setOpen]);
  return (
    <div ref={box} className="mt-picker">
      <button type="button" className="mt-picker-btn" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        {label}
        <CaretDown size={16} weight="bold" className={`mt-caret ${open ? "is-open" : ""}`} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="dialog" aria-label="Choose a market" className="mt-pop"
            initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}>
            {children}
          </motion.div>
        )}
      </AnimatePresence>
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
  const [view, setView] = useState<"positions" | "about">("positions");
  const [pick, setPick] = useState(false);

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
  const select = (next: string) => { setPick(false); router.replace(`${path}?m=${encodeURIComponent(next)}`, { scroll: false }); };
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
    <div className="mt">
      <PerpPrintBanner />
      {/* market bar: the switcher, then the numbers that matter, in one line */}
      <section className="mt-bar">
        <Picker open={pick} setOpen={setPick} label={
          <>
            <MarketIcon t={t} size={36} />
            <span className="mt-name-wrap">
              <span className="mt-name">{marketName(t)}</span>
              <span className="mt-id num">{t.id} · USDC perp{live ? ` · ${live.maxLev}×` : ""}</span>
            </span>
          </>
        }>
          <div className="mt-seg" role="tablist" aria-label="Perp groups">
            {([["housing", "Housing Perps"], ["other", "Real-World Perps"]] as const).map(([g, title]) => (
              <button key={g} role="tab" aria-selected={group === g} onClick={() => switchGroup(g)} className={group === g ? "is-on" : ""}>
                {title} <span className="num">{counts[g]}</span>
              </button>
            ))}
          </div>
          <label className="mt-search">
            <MagnifyingGlass size={16} aria-hidden />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search city…" aria-label="Search markets" />
          </label>
          {group === "housing" && (
            <div className="mt-sub">
              {(["home", "rent"] as const).map((k) => (
                <button key={k} onClick={() => setTab(k)} className={tab === k ? "is-on" : ""}>{k === "home" ? "Homes" : "Rents"}</button>
              ))}
            </div>
          )}
          <div className="mt-row mt-row-head"><span>Market</span><span>OI · 1y</span></div>
          <ol className="mt-list">
            {ranked.map(({ t: x, live: lm }) => (
              <li key={x.id}>
                <button onClick={() => select(x.id)} className={`mt-row ${x.id === t.id ? "is-on" : ""}`}>
                  <span className="mt-row-name">
                    <MarketIcon t={x} size={24} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{marketName(x)}</span>
                      <span className="block text-[12px] text-muted num">{fmtLevel(x)}</span>
                    </span>
                  </span>
                  <span className="text-right num">
                    <span className="block text-[13px]">{lm ? `$${compact(oiOf(lm))}` : "–"}</span>
                    <span className={`block text-[12px] ${(x.yoy_pct ?? 0) >= 0 ? "text-up" : "text-down"}`}>{pct(x.yoy_pct, 1)}</span>
                  </span>
                </button>
              </li>
            ))}
            {ranked.length === 0 && <li className="px-3 py-6 text-center text-muted text-sm">No markets match.</li>}
          </ol>
        </Picker>

        <div className="mt-stats">
          <HeaderStat label="Mark" value={live ? usd(live.mark) : "–"} title="Index × (1 + skew premium). Trades fill here." />
          <HeaderStat label="Oracle" value={fmtLevel(t, live?.index ?? t.level)} title="Council-published Zillow value" />
          <HeaderStat label="1y change" value={pct(t.yoy_pct)} tone={(t.yoy_pct ?? 0) >= 0 ? "up" : "down"} />
          <HeaderStat label="Open interest" value={live ? usd(oiOf(live)) : "–"} />
          <HeaderStat label="Rent yield" value={bps(t.yield_bps)} />
          <HeaderStat label="Funding to longs / yr" value={live ? pct(live.longApr * 100) : carry == null ? "–" : pct(carry)}
            tone={(live ? live.longApr : carry ?? 0) >= 0 ? "up" : "down"} title={`Rent yield − ${(cash / 100).toFixed(2)}% cash rate, plus skew`} />
          <HeaderStat label="Next funding" value={nextFunding == null ? "–" : hms(nextFunding)} />
        </div>
        {live?.paused && <span className="chip text-down">feed paused</span>}
      </section>

      <div className="mt-grid">
        <div className="mt-main">
          {/* chart: the price is the hero, as on Robinhood */}
          <section className="mt-card mt-chart">
            <CandleChart data={h} symbol={t.id} exchange={Object.values(t.source)[0]?.attribution.split(",")[0] ?? null} height={420}
              priceFmt={(v) => fmtLevel(t, v)}
              axisFmt={(v) => (t.unit === "USD" ? `$${compact(v)}` : v.toLocaleString("en-US", { maximumFractionDigits: v < 10 ? 3 : 1 }))} />
            <div className="mt-chart-foot">
              <SourceBadge t={t} />
              <span className="num">{h.length ? `${h[0].d} → ${h[h.length - 1].d} · monthly` : ""}</span>
            </div>
          </section>

          {/* bottom panel: positions and the market's facts, as tabs */}
          <section className="mt-card">
            <div className="mt-tabs" role="tablist">
              {(["positions", "about"] as const).map((v) => (
                <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={view === v ? "is-on" : ""}>
                  {v === "positions" ? "Positions" : "About this market"}
                </button>
              ))}
            </div>
            {view === "positions" ? (
              <div className="mt-pane">
                {live ? <Positions m={live} city={marketName(t)} empty={<p className="text-sm text-muted">{s ? "No open position here yet." : "Connect a wallet to see your positions here."}</p>} />
                  : <p className="text-sm text-muted">{chain.isError ? "Could not read this market from the chain." : chain.isLoading ? "Loading market…" : "This market is not live yet."}</p>}
              </div>
            ) : (
              <div className="mt-pane space-y-4 text-[15px] leading-relaxed">
                <p>
                  <b>{marketName(t)}</b> tracks{" "}
                  {isOther(t) ? <>{t.name} ({t.unit}), a monthly US government series</>
                    : t.kind === "rent" ? <>the typical monthly asking rent in {city}, from the Zillow Observed Rent Index (ZORI)</>
                    : <>the typical home value in {city}, from the Zillow Home Value Index (ZHVI)</>}
                  . A council of 5 publishes each monthly print on-chain; 3 of 5 must agree, and a move over{" "}
                  {((t.max_move_bps ?? (t.id === "US-DINING" ? 1000 : 500)) / 100).toFixed(0)}% pauses the feed.
                </p>
                <p className="text-muted">
                  {t.kind !== "home"
                    ? "This index pays no yield, so funding comes only from skew: the crowded side pays the other side and the pool."
                    : `Longs earn the city's rent yield (${bps(t.yield_bps)}) minus the ${(cash / 100).toFixed(2)}% cash rate, paid as funding every period. Crowded sides pay a skew premium.`}{" "}
                  Your counterparty is the LP vault, so there is no order book and no spread to cross.
                </p>
                <dl className="mt-facts num">
                  <div><dt>Latest print</dt><dd>{fmtLevel(t)} ({t.as_of})</dd></div>
                  <div><dt>Month on month</dt><dd>{pct(t.mom_pct)}</dd></div>
                  <div><dt>Oracle round</dt><dd>{feed?.round ?? "–"}</dd></div>
                  <div><dt>Funding interval</dt><dd>{live ? `${(live.intervalSecs / 3600).toFixed(live.intervalSecs < 3600 ? 2 : 0)} h` : "–"}</dd></div>
                  {Object.entries(t.source).map(([k, src]) => (
                    <Fragment key={k}><div className="sm:col-span-2"><dt>Source ({k})</dt>
                      <dd className="truncate"><a className="text-accent hover:underline" href={src.url} target="_blank" rel="noreferrer">{src.attribution}</a> · sha256 {src.sha256.slice(0, 10)}…</dd></div></Fragment>
                  ))}
                </dl>
              </div>
            )}
          </section>

          {/* prediction markets on this city's next print */}
          <section className="mt-predict">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="mt-h2">Predict {isOther(t) ? marketName(t) : city.replace(/,.*$/, "")}&apos;s next print</h2>
              <Link href="/events" className="text-sm text-accent hover:underline whitespace-nowrap">All predictions <ArrowRight size={14} className="inline-block align-[-2px]" aria-hidden /></Link>
            </div>
            {pm.isError ? <p className="text-sm text-muted">Could not load prediction markets from the chain.</p>
              : pmMarkets.length === 0 ? <p className="text-sm text-muted">No open prediction markets on this feed yet.</p>
              : <div className="grid sm:grid-cols-2 gap-3">{pmMarkets.map((m) => <PmCard key={m.key} m={m} city={city} unit={t.unit} />)}</div>}
          </section>
        </div>

        {/* trade: sticky on the right */}
        <aside className="mt-side">
          {live ? <TradePanel m={live} city={marketName(t)} /> : (
            <div className="mt-card mt-pane text-sm text-muted">This market is not on the connected cluster yet. Run the keepers bootstrap to open it.</div>
          )}
          {live && (
            <div className="mt-card mt-pane text-sm space-y-2 num">
              <div className="flex justify-between"><span className="text-muted">Long OI</span><span className="text-up">{usd(live.oiLong)}</span></div>
              <div className="flex justify-between"><span className="text-muted">Short OI</span><span className="text-down">{usd(live.oiShort)}</span></div>
              <Bar long={live.oiLong} short={live.oiShort} cap={live.cap} />
              <div className="flex justify-between"><span className="text-muted">Skew</span><span>{skew >= 0 ? "+" : ""}{skew.toFixed(1)}% {skew > 0 ? "long" : skew < 0 ? "short" : ""}</span></div>
              <div className="flex justify-between"><span className="text-muted">Cap per side</span><span>{usd(live.cap)}</span></div>
            </div>
          )}
          <Link href="/markets" className="mt-back"><ArrowLeft size={14} aria-hidden /> All markets</Link>
        </aside>
      </div>
    </div>
  );
}
