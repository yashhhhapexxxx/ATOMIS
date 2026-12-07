"use client";
// Market listing (Coinbase / Robinhood style): one professional table per group, pinned headline
// markets first, then the rest ranked highest-first by the chosen column. A row opens the terminal.
import Link from "next/link";
import { useMemo, useState } from "react";
import { bps, cityName, compact, fmtLevel, pct, useChain, useHistory, useTiles, usd, type LiveMarket, type Tile } from "@/lib/data";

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

/** Two-letter badge with a stable hue per market, standing in for a logo. */
function Badge({ t }: { t: Tile }) {
  const label = marketName(t).replace(/^US /, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  let h = 0;
  for (const ch of t.id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const hue = isOther(t) ? 35 + (h % 40) : 120 + (h % 60);
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white"
      style={{ background: `linear-gradient(135deg, hsl(${hue} 42% 38%), hsl(${hue + 25} 45% 28%))` }} aria-hidden>
      {label}
    </span>
  );
}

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

function Th({ k, label, sort, setSort, className = "" }: { k: SortKey; label: string; sort: SortKey; setSort: (k: SortKey) => void; className?: string }) {
  return (
    <th className={`px-3 py-3 font-medium ${className}`}>
      <button onClick={() => setSort(k)} className={`inline-flex items-center gap-1 hover:text-text ${sort === k ? "text-text" : ""}`}>
        {label}{sort === k && <span aria-hidden>↓</span>}
      </button>
    </th>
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

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">Markets</div>
          <h1 className="section-title mt-1">Trade the real economy, 24/7, in USDC</h1>
          <p className="text-muted text-sm mt-1">Perpetual futures on US home prices, rents and everyday prices. Settled on Solana against an on-chain oracle.</p>
        </div>
      </header>

      {/* group switch */}
      <nav className="grid grid-cols-2 gap-3" aria-label="Perp groups">
        {([
          ["housing", "Housing Perps", "Home values and rents across US cities · longs earn rent yield"],
          ["other", "Real-World Perps", "Gas, eggs, used cars, airfares, dining, electricity…"],
        ] as const).map(([g, title, subtitle]) => (
          <button key={g} onClick={() => reset(() => { setGroup(g); setSub("all"); setSort("featured"); })} aria-pressed={group === g}
            className={`card text-left px-5 py-4 transition ${group === g ? "ring-2 ring-accent" : "opacity-70 hover:opacity-100"}`}>
            <div className="flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-extrabold tracking-tight">{title}</span>
              <span className="chip num">{all.filter((t) => (g === "other" ? isOther(t) : !isOther(t))).length}</span>
            </div>
            <div className="text-xs sm:text-sm text-muted mt-1">{subtitle}</div>
          </button>
        ))}
      </nav>

      {/* summary strip */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="card p-4"><div className="text-[11px] uppercase tracking-wide text-muted">Markets</div><div className="text-2xl font-bold num mt-1">{groupTiles.length}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-wide text-muted">Open interest</div><div className="text-2xl font-bold num mt-1">{usd(totalOi)}</div></div>
        {gainer && <Link href={`/markets?m=${gainer.id}`} className="card p-4 hover:ring-1 hover:ring-accent"><div className="text-[11px] uppercase tracking-wide text-muted">Top gainer · 1y</div><div className="font-semibold mt-1 truncate">{marketName(gainer)}</div><div className="num text-up text-sm">{pct(gainer.yoy_pct)}</div></Link>}
        {loser && <Link href={`/markets?m=${loser.id}`} className="card p-4 hover:ring-1 hover:ring-accent"><div className="text-[11px] uppercase tracking-wide text-muted">Top loser · 1y</div><div className="font-semibold mt-1 truncate">{marketName(loser)}</div><div className="num text-down text-sm">{pct(loser.yoy_pct)}</div></Link>}
      </section>

      {/* table */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          {group === "housing" && (["all", "home", "rent"] as const).map((k) => (
            <button key={k} onClick={() => reset(() => setSub(k))}
              className={`rounded-full px-3 py-1.5 text-sm ${sub === k ? "bg-text text-bg font-semibold" : "text-muted hover:bg-panel-2"}`}>
              {k === "all" ? "All" : k === "home" ? "Home prices" : "Rents"}
            </button>
          ))}
          {sort !== "featured" && <button onClick={() => reset(() => setSort("featured"))} className="chip hover:text-text">Featured order ✕</button>}
          <input value={q} onChange={(e) => reset(() => setQ(e.target.value))} placeholder="Search markets"
            aria-label="Search markets" className="ml-auto w-56 rounded-full border border-line bg-bg px-4 py-1.5 text-sm" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="text-left text-xs text-muted border-b border-line">
              <tr>
                <th className="px-4 py-3 font-medium w-10">#</th>
                <th className="px-3 py-3 font-medium">Market</th>
                <Th k="price" label="Price" sort={sort} setSort={(k) => reset(() => setSort(k))} className="text-right" />
                <Th k="m1" label="1M" sort={sort} setSort={(k) => reset(() => setSort(k))} className="text-right" />
                <Th k="y1" label="1Y" sort={sort} setSort={(k) => reset(() => setSort(k))} className="text-right" />
                <th className="px-3 py-3 font-medium">5Y chart</th>
                {group === "housing" && <Th k="yield" label="Rent yield" sort={sort} setSort={(k) => reset(() => setSort(k))} className="text-right" />}
                <Th k="funding" label="Funding / yr" sort={sort} setSort={(k) => reset(() => setSort(k))} className="text-right" />
                <Th k="oi" label="Open interest" sort={sort} setSort={(k) => reset(() => setSort(k))} className="text-right" />
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {shown.map((t, i) => {
                const lm = live[t.id];
                const f = fundingOf(t, lm);
                const pinned = sort === "featured" && PINNED.includes(t.id);
                return (
                  <tr key={t.id} className="market-row border-b border-line/70 last:border-0">
                    <td className="px-4 py-3 text-muted num">{(page - 1) * PAGE + i + 1}</td>
                    <td className="px-3 py-3">
                      <Link href={`/markets?m=${encodeURIComponent(t.id)}`} className="flex items-center gap-3">
                        <Badge t={t} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 font-semibold">{marketName(t)}{pinned && <span className="chip text-accent">Featured</span>}</span>
                          <span className="block text-xs text-muted num">{t.id} · {t.unit === "USD" ? "USD" : t.unit}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-right num font-medium">{fmtLevel(t)}</td>
                    <td className={`px-3 py-3 text-right num ${(t.mom_pct ?? 0) >= 0 ? "text-up" : "text-down"}`}>{pct(t.mom_pct)}</td>
                    <td className={`px-3 py-3 text-right num ${(t.yoy_pct ?? 0) >= 0 ? "text-up" : "text-down"}`}>{pct(t.yoy_pct)}</td>
                    <td className="px-3 py-2"><Spark id={t.id} /></td>
                    {group === "housing" && <td className="px-3 py-3 text-right num text-gold">{bps(t.yield_bps)}</td>}
                    <td className={`px-3 py-3 text-right num ${f >= 0 ? "text-up" : "text-down"}`} title="Annual funding paid to longs (negative = longs pay)">{pct(f)}</td>
                    <td className="px-3 py-3 text-right num">{lm ? `$${compact(oiOf(lm))}` : "–"}</td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/markets?m=${encodeURIComponent(t.id)}`} className="btn bg-accent text-white text-xs px-4 py-1.5">Trade</Link>
                    </td>
                  </tr>
                );
              })}
              {shown.length === 0 && <tr><td colSpan={10} className="px-4 py-10 text-center text-muted">No markets match “{q}”.</td></tr>}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
            <span className="text-muted num">{(page - 1) * PAGE + 1}–{Math.min(page * PAGE, rows.length)} of {rows.length}</span>
            <div className="flex gap-1">
              <button className="btn bg-panel-2 px-3 py-1.5 text-xs" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
              <button className="btn bg-panel-2 px-3 py-1.5 text-xs" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
