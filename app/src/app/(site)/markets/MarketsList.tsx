"use client";
import { ArrowDown, ArrowRight } from "@phosphor-icons/react";
// Market listing (kit layout): big stats, then the ranked table with a trade card on the right.
// Pinned headline markets first, then highest-first by the chosen column. Click a row to trade it here;
// the arrow opens the full terminal (chart, about, positions).
import Link from "next/link";
import { useMemo, useState } from "react";
import TradePanel from "@/components/TradePanel";
import { AssetCell, BigStats, Chips, ListCard, PageHead, RowArrow, SplitLayout, rowCls } from "@/components/kit";
import GoldShine from "@/components/GoldShine";
import { bps, cityName, compact, fmtLevel, pct, useChain, useHistory, useTiles, type LiveMarket, type Tile } from "@/lib/data";

type Group = "housing" | "other";
type Sub = "all" | "home" | "rent";
type SortKey = "featured" | "price" | "m1" | "y1" | "yield" | "funding" | "oi";

const PINNED = ["MIAMI-HOME", "SF-HOME", "NYC-HOME"];
const PAGE = 25;

export const isOther = (t: Tile) => t.kind === "macro" || t.id === "US-DINING";
const isPerp = (t: Tile) => (t.kind === "home" && !!t.yield_bps) || t.kind === "rent" || isOther(t);
export const marketName = (t: Tile) =>
  isOther(t) ? t.name.replace(/ \(CPI\)$/, "") : `${cityName(t).replace(/,.*$/, "")} ${t.kind === "rent" ? "Rent" : "House"}`;
const oiOf = (m?: LiveMarket) => (m ? m.oiLong + m.oiShort : 0);
const fundingOf = (t: Tile, m?: LiveMarket) => (m ? m.longApr * 100 : t.yield_bps != null ? (t.yield_bps - (t.kind === "home" ? 380 : 0)) / 100 : 0);

/** 5-year sparkline, fetched per visible row (history files are small and cached). */
function Spark({ id }: { id: string }) {
  const h = useHistory(id);
  const pts = (h.data ?? []).slice(-60);
  if (pts.length < 2) return <span className="block h-8 w-28" />;
  const lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v));
  const up = pts[pts.length - 1].v >= pts[0].v;
  const d = pts.map((p, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * 112).toFixed(1)} ${(30 - ((p.v - lo) / (hi - lo || 1)) * 28).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 112 32" className="h-8 w-28" aria-hidden>
      <path d={d} fill="none" stroke={up ? "var(--up)" : "var(--down)"} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function MarketsList() {
  const tiles = useTiles();
  const chain = useChain();
  const [group, setGroup] = useState<Group>("housing");
  const [sub, setSub] = useState<Sub>("all");
  const [sort, setSort] = useState<SortKey>("featured");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string | null>(null);

  const all = useMemo(() => (tiles.data?.tiles ?? []).filter(isPerp), [tiles.data]);
  const live = chain.data?.live ?? {};

  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const list = all.filter((t) => (group === "other" ? isOther(t) : !isOther(t)))
      .filter((t) => group === "other" || sub === "all" || t.kind === sub)
      .filter((t) => !ql || t.name.toLowerCase().includes(ql) || t.id.toLowerCase().includes(ql));
    const val: Record<Exclude<SortKey, "featured">, (t: Tile) => number> = {
      price: (t) => t.level, m1: (t) => t.mom_pct ?? -Infinity, y1: (t) => t.yoy_pct ?? -Infinity,
      yield: (t) => t.yield_bps ?? -Infinity, funding: (t) => fundingOf(t, live[t.id]), oi: (t) => oiOf(live[t.id]),
    };
    return [...list].sort((a, b) => {
      if (sort === "featured") {
        const pa = PINNED.indexOf(a.id), pb = PINNED.indexOf(b.id);
        if (pa !== -1 || pb !== -1) return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
        // highest open interest first; before any trading, the largest metros (Zillow size rank) lead
        return oiOf(live[b.id]) - oiOf(live[a.id]) || (a.size_rank ?? 9e9) - (b.size_rank ?? 9e9) || a.name.localeCompare(b.name);
      }
      return val[sort](b) - val[sort](a);
    });
  }, [all, group, sub, q, sort, live]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const groupTiles = all.filter((t) => (group === "other" ? isOther(t) : !isOther(t)));
  const totalOi = groupTiles.reduce((s, t) => s + oiOf(live[t.id]), 0);
  const gainer = [...groupTiles].sort((a, b) => (b.yoy_pct ?? -1e9) - (a.yoy_pct ?? -1e9))[0];
  const loser = [...groupTiles].sort((a, b) => (a.yoy_pct ?? 1e9) - (b.yoy_pct ?? 1e9))[0];
  const reset = (fn: () => void) => { fn(); setPage(1); };

  if (tiles.isLoading) return <p className="text-muted">Loading markets…</p>;

  const selT = shown.find((t) => t.id === sel) ?? shown[0];
  const selM = selT ? live[selT.id] : undefined;
  const setS = (k: SortKey) => reset(() => setSort(k));

  return (
    <div className="space-y-7">
      <PageHead eyebrow="Markets" title={<>Trade the <GoldShine>real economy.</GoldShine></>}
        sub="Perpetual futures on US home prices and rents. 24/7, in USDC." />
      <BigStats items={[
        { label: "Markets", value: groupTiles.length },
        { label: "Open interest", value: totalOi, prefix: "$", compact: true, decimals: 1 },
        { label: "Top gainer · 1Y", node: gainer ? <Link href={`/markets?m=${gainer.id}`} className="flex items-baseline gap-2"><span className="text-[22px]">{marketName(gainer)}</span><span className="text-up">{pct(gainer.yoy_pct, 1)}</span></Link> : "–" },
        { label: "Top loser · 1Y", node: loser ? <Link href={`/markets?m=${loser.id}`} className="flex items-baseline gap-2"><span className="text-[22px]">{marketName(loser)}</span><span className="text-down">{pct(loser.yoy_pct, 1)}</span></Link> : "–" },
      ]} />

      {/* the two standout headings */}
      <nav className="flex gap-8 border-b border-line" aria-label="Perp groups">
        {([["housing", "Housing Perps"], ["other", "Real-World Perps"]] as const).map(([g, title]) => (
          <button key={g} onClick={() => reset(() => { setGroup(g); setSub("all"); setSort("featured"); setSel(null); })} aria-pressed={group === g}
            className={`-mb-px border-b-2 pb-3 text-2xl font-extrabold tracking-tight transition ${group === g ? "border-[var(--brass)] text-text" : "border-transparent text-muted hover:text-text"}`}>
            {title} <span className="num align-middle text-sm font-semibold text-muted">{all.filter((t) => (g === "other" ? isOther(t) : !isOther(t))).length}</span>
          </button>
        ))}
      </nav>

      <SplitLayout
        list={
          <ListCard
            toolbar={<>
              {group === "housing" && <Chips items={[["all", "All"], ["home", "Home prices"], ["rent", "Rents"]] as const} value={sub} onChange={(k) => reset(() => setSub(k))} />}
              {sort !== "featured" && <button onClick={() => reset(() => setSort("featured"))} className="chip hover:text-text">Featured order ✕</button>}
              <input value={q} onChange={(e) => reset(() => setQ(e.target.value))} placeholder="Search markets" aria-label="Search markets"
                className="ml-auto w-56 rounded-full border border-line bg-surface px-4 py-2 text-sm" />
            </>}
            minWidth={1000}
            cols={[
              { label: "#", className: "w-10" }, { label: "Asset" },
              { label: <SortBtn k="price" label="Price" sort={sort} setSort={setS} />, align: "right" },
              { label: <SortBtn k="m1" label="1M" sort={sort} setSort={setS} />, align: "right" },
              { label: <SortBtn k="y1" label="1Y" sort={sort} setSort={setS} />, align: "right" },
              { label: "5Y chart" },
              ...(group === "housing" ? [{ label: <SortBtn k="yield" label="Rent yield" sort={sort} setSort={setS} />, align: "right" as const }] : []),
              { label: <SortBtn k="funding" label="Funding / yr" sort={sort} setSort={setS} />, align: "right" },
              { label: <SortBtn k="oi" label="Open interest" sort={sort} setSort={setS} />, align: "right" },
              { label: "" },
            ]}
            footer={pages > 1 ? (
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted num">{(page - 1) * PAGE + 1}–{Math.min(page * PAGE, rows.length)} of {rows.length}</span>
                <div className="flex gap-1">
                  <button className="rounded-lg border border-line px-3 py-2 text-xs disabled:opacity-40" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                  <button className="rounded-lg border border-line px-3 py-2 text-xs disabled:opacity-40" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
                </div>
              </div>
            ) : undefined}
          >
            {shown.map((t, i) => {
              const lm = live[t.id];
              const f = fundingOf(t, lm);
              const pinned = sort === "featured" && PINNED.includes(t.id);
              const active = selT?.id === t.id;
              return (
                <tr key={t.id} className={rowCls(active)} onClick={() => setSel(t.id)}>
                  <td className="px-5 py-4 text-muted num">{(page - 1) * PAGE + i + 1}</td>
                  <td className="px-5 py-4">
                    <AssetCell t={t} title={<span className="flex items-center gap-2">{t.id}{pinned && <span className="rounded-full bg-[var(--predict-tint)] px-2 py-1 text-[10px] font-semibold text-[var(--predict)]">Featured</span>}</span>}
                      sub={`${marketName(t)} ${isOther(t) ? "Perp" : t.kind === "rent" ? "Rent Perp" : "Home Perp"}`} />
                  </td>
                  <td className="px-5 py-4 text-right num font-semibold">{fmtLevel(t, lm?.index ?? t.level)}</td>
                  <td className={`px-5 py-4 text-right num ${(t.mom_pct ?? 0) >= 0 ? "text-up" : "text-down"}`}>{pct(t.mom_pct)}</td>
                  <td className={`px-5 py-4 text-right num ${(t.yoy_pct ?? 0) >= 0 ? "text-up" : "text-down"}`}>{pct(t.yoy_pct)}</td>
                  <td className="px-5 py-3"><Spark id={t.id} /></td>
                  {group === "housing" && <td className="px-5 py-4 text-right num font-semibold text-gold">{bps(t.yield_bps)}</td>}
                  <td className={`px-5 py-4 text-right num ${f >= 0 ? "text-up" : "text-down"}`} title="Annual funding paid to longs (negative = longs pay)">{pct(f)}</td>
                  <td className="px-5 py-4 text-right num">{lm ? `$${compact(oiOf(lm))}` : "–"}</td>
                  <td className="px-5 py-4 text-right"><RowArrow active={active} href={`/markets?m=${encodeURIComponent(t.id)}`} label={`Open ${t.id}`} /></td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={10} className="px-5 py-10 text-center text-muted">{tiles.isError ? "Could not load the market list. Refresh to try again." : q ? `No markets match “${q}”.` : "No markets in this group yet."}</td></tr>}
          </ListCard>
        }
        side={selT && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-[22px] border border-line bg-surface px-5 py-4">
              <AssetCell t={selT} title={marketName(selT)} sub={<span className="num">{fmtLevel(selT, selM?.index ?? selT.level)} · <span className={(selT.yoy_pct ?? 0) >= 0 ? "text-up" : "text-down"}>{pct(selT.yoy_pct, 1)} 1Y</span></span>} />
              <Link href={`/markets?m=${encodeURIComponent(selT.id)}`} className="text-sm font-semibold text-[var(--brass-text)] hover:underline">Chart <ArrowRight size={14} className="inline-block align-[-2px]" aria-hidden /></Link>
            </div>
            {selM ? <TradePanel key={selT.id} m={selM} city={marketName(selT)} /> :
              <div className="rounded-[22px] border border-line bg-surface p-6 text-sm text-muted">{chain.isLoading ? "Loading live market data…" : chain.isError ? "Could not read live market data from the chain. Refresh to try again." : "This market isn't live yet."}</div>}
          </div>
        )}
      />
    </div>
  );
}

function SortBtn({ k, label, sort, setSort }: { k: SortKey; label: string; sort: SortKey; setSort: (k: SortKey) => void }) {
  return (
    <button onClick={() => setSort(k)} className={`inline-flex items-center gap-1 hover:text-text ${sort === k ? "text-text" : ""}`}>
      {label}{sort === k && <ArrowDown size={12} className="ml-1 inline-block align-[-1px]" aria-hidden />}
    </button>
  );
}
