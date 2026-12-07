"use client";
// /predict: every print market in one place, laid out like a prediction-market exchange:
// category bar, featured market, grid of chance cards (Yes / No), and a sticky buy card + parlay slip.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BN, fx, humanError, num, pda, programs, PublicKey } from "@/chain";
import { cityName, useTiles, usd, type Tile } from "@/lib/data";
import { question, usePmMarkets, type PmView } from "@/lib/pm";
import PmCard from "@/components/PmCard";
import MarketIcon from "@/components/MarketIcon";
import GoldShine from "@/components/GoldShine";
import { PageHead, AmountBox, AssetCell, BigStats, CTA_GRAD, Cta, InfoRows, ListCard, Notice, rowCls } from "@/components/kit";
import { cuIx, SYS, TOKEN, useRefresh, useSigner } from "@/lib/wallet";

const EDGE = 0.03, MAX_MULT = 25, MIN_LEG_P = 0.05;
const FEATURED = ["MIAMI-HOME", "SF-HOME", "NYC-HOME"];
type Tab = "ending" | "trending" | "new" | "resolved";
type Group = "housing" | "other" | "all";
const isOther = (t?: Tile) => !!t && (t.kind === "macro" || t.id === "US-DINING");
const label = (t?: Tile) => (!t ? "Market" : isOther(t) ? t.name.replace(/ \(CPI\)$/, "") : cityName(t).replace(/,.*$/, ""));
const cents = (p: number) => `${(p * 100).toFixed(1)}¢`;

function useNow() {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => { const i = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(i); }, []);
  return now;
}
const left = (s: number) => (s <= 0 ? "awaiting print" : s > 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`);

/* eslint-disable @typescript-eslint/no-explicit-any */
function useMyActivity() {
  const s = useSigner();
  return useQuery({
    queryKey: ["pm-activity", s?.owner.toBase58()],
    enabled: !!s, refetchInterval: 20_000,
    queryFn: async () => {
      const p = programs().predict;
      const owner = s!.owner.toBase58();
      const [shares, parlays] = await Promise.all([
        p.account.userShares.all([{ memcmp: { offset: 8, bytes: owner } }]) as Promise<any[]>,
        p.account.parlay.all([{ memcmp: { offset: 8, bytes: owner } }]) as Promise<any[]>,
      ]);
      return {
        shares: shares.map(({ account: a }) => ({ market: a.market.toBase58(), yes: fx(a.yes), no: fx(a.no) })).filter((x) => x.yes + x.no > 0),
        parlays: parlays.map(({ publicKey, account: a }) => ({
          key: publicKey.toBase58(), n: num(a.n), legs: (a.legs as any[]).slice(0, num(a.n)).map((k) => k.toBase58()),
          picks: (a.picks as boolean[]).slice(0, num(a.n)), stake: fx(a.stake), payout: fx(a.payout), settled: !!a.settled,
        })),
      };
    },
  });
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export default function PredictPage() {
  const tiles = useTiles();
  const pm = usePmMarkets();
  const s = useSigner();
  const refresh = useRefresh();
  const now = useNow();
  const act = useMyActivity();
  const [group, setGroup] = useState<Group>("all");
  const [tab, setTab] = useState<Tab>("trending");
  const [q, setQ] = useState("");
  const [mine, setMine] = useState(false);
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [howOpen, setHowOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [legs, setLegs] = useState<Record<string, boolean>>({});
  const [stake, setStake] = useState(5);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const tileOfFeed = useMemo(() => {
    const m = new Map<string, Tile>();
    for (const t of tiles.data?.tiles ?? []) m.set(pda.feed(t.id).toBase58(), t);
    return m;
  }, [tiles.data]);
  const all = useMemo(() => pm.data ?? [], [pm.data]);
  const byKey = useMemo(() => new Map(all.map((m) => [m.key, m])), [all]);
  const heldKeys = useMemo(() => new Set((act.data?.shares ?? []).map((x) => x.market)), [act.data]);
  const inGroup = (m: PmView) => group === "all" || (group === "other") === isOther(tileOfFeed.get(m.feed));

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const base = all.filter(inGroup).filter((m) => (tab === "resolved" ? m.resolved : !m.resolved))
      .filter((m) => !ql || label(tileOfFeed.get(m.feed)).toLowerCase().includes(ql) || (tileOfFeed.get(m.feed)?.id ?? "").toLowerCase().includes(ql))
      .filter((m) => !mine || heldKeys.has(m.key));
    const sorters: Record<Tab, (a: PmView, b: PmView) => number> = {
      ending: (a, b) => a.expiryTs - b.expiryTs || b.volume - a.volume,
      trending: (a, b) => b.volume - a.volume,
      new: (a, b) => b.roundTarget - a.roundTarget || b.expiryTs - a.expiryTs,
      resolved: (a, b) => b.expiryTs - a.expiryTs,
    };
    return [...base].sort(sorters[tab]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, group, tab, q, mine, heldKeys, tileOfFeed]);

  const featured = useMemo(() => FEATURED.map((id) => {
    const feed = pda.feed(id).toBase58();
    return all.filter((m) => m.feed === feed && !m.resolved && m.strikeBps === 0).sort((a, b) => a.expiryTs - b.expiryTs)[0];
  }).filter(Boolean) as PmView[], [all]);

  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [group, tab, q, mine]);
  const PAGE = 18;
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const shown = list.slice((page - 1) * PAGE, page * PAGE);

  const open = all.filter((m) => !m.resolved);
  const weekEnd = now + 7 * 86400;
  const resolvedMonth = all.filter((m) => m.resolved && m.expiryTs > now - 31 * 86400).length;
  const sel = selected ? byKey.get(selected) : undefined;
  const selTile = sel ? tileOfFeed.get(sel.feed) : undefined;

  // parlay slip
  const picked = Object.keys(legs).map((k) => byKey.get(k)).filter(Boolean) as PmView[];
  const sameFeed = new Set(picked.map((m) => m.feed)).size !== picked.length;
  const odds = picked.reduce((o, m) => o / Math.max(MIN_LEG_P, legs[m.key] ? m.pYes : 1 - m.pYes), 1);
  const payout = Math.min(stake * odds * (1 - EDGE), stake * MAX_MULT);
  const toggleLeg = (m: PmView, yes: boolean) => setLegs((l) => {
    const n = { ...l };
    if (n[m.key] === yes) delete n[m.key]; else if (Object.keys(n).length < 4 || m.key in n) n[m.key] = yes;
    return n;
  });

  const placeParlay = async () => {
    if (!s?.usdcAta || !s.mint) return;
    setBusy("parlay"); setMsg(null);
    try {
      const nonce = Date.now();
      const pool = pda.parlayPool(s.mint);
      await s.p.predict.methods.createParlay(new BN(nonce), picked.map((m) => legs[m.key]), new BN(Math.round(stake * 1e6))).accountsPartial({
        owner: s.owner, pool, vault: pda.parlayVault(pool), parlay: pda.parlay(s.owner, nonce), userUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).remainingAccounts(picked.map((m) => ({ pubkey: new PublicKey(m.key), isSigner: false, isWritable: false })))
        .preInstructions([cuIx()]).rpc();
      setMsg({ ok: true, text: `Parlay placed: ${picked.length} legs, ${usd(stake)} to win ${usd(payout, 2)}` });
      setLegs({}); refresh(); act.refetch();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(null); }
  };

  const settleParlay = async (p: { key: string; legs: string[] }) => {
    if (!s?.usdcAta || !s.mint) return;
    setBusy(p.key); setMsg(null);
    try {
      const pool = pda.parlayPool(s.mint);
      await s.p.predict.methods.settleParlay().accountsPartial({
        pool, vault: pda.parlayVault(pool), parlay: new PublicKey(p.key), owner: s.owner, ownerUsdc: s.usdcAta, tokenProgram: TOKEN,
      }).remainingAccounts(p.legs.map((k) => ({ pubkey: new PublicKey(k), isSigner: false, isWritable: false }))).preInstructions([cuIx()]).rpc();
      setMsg({ ok: true, text: "Parlay settled" });
      refresh(); act.refetch();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(null); }
  };

  if (pm.isLoading || tiles.isLoading) return <p className="text-muted">Loading markets…</p>;

  const CATS = [
    ["trending", "Trending", "trending", "all"], ["new", "New", "new", "all"], ["ending", "Ending soon", "ending", "all"],
    ["housing", "Housing", "trending", "housing"], ["real", "Real-World", "trending", "other"], ["resolved", "Resolved", "resolved", "all"],
  ] as const;
  const cat = CATS.find((c) => c[2] === tab && c[3] === group)?.[0] ?? "trending";
  const hero = featured[0];
  const heroT = hero ? tileOfFeed.get(hero.feed) : undefined;

  return (
    <div className="space-y-6">
      {/* category bar */}
      <div className="sticky top-[72px] z-20 -mx-4 border-b border-line bg-[#fdfaf6]/90 px-4 backdrop-blur-xl sm:-mx-6 sm:px-6">
        <div className="flex items-center gap-1 overflow-x-auto py-2.5">
          {CATS.map(([k, l, t, g]) => (
            <button key={k} onClick={() => { setTab(t); setGroup(g); setSelected(null); }}
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold transition ${cat === k ? "bg-[#2b2118] text-[#f8f1e7]" : "text-muted hover:text-text"}`}>
              {k === "trending" && <span aria-hidden className="mr-1">↗</span>}{l}
            </button>
          ))}
          {s && <button onClick={() => setMine(!mine)} className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold ${mine ? "bg-[#fcf1f1] text-[#b9707f]" : "text-muted hover:text-text"}`}>My bets</button>}
          <div className="ml-auto flex shrink-0 rounded-full border border-line bg-white p-0.5 text-xs font-semibold">
            {(["list", "grid"] as const).map((k) => <button key={k} onClick={() => setLayout(k)} aria-pressed={layout === k} className={`rounded-full px-3 py-1 ${layout === k ? "bg-[#f8f1e7] text-text" : "text-muted"}`}>{k === "list" ? "☰ List" : "▦ Cards"}</button>)}
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets" aria-label="Search markets"
            className="w-56 shrink-0 rounded-full border border-line bg-white px-4 py-1.5 text-sm" />
        </div>
      </div>

      <PageHead eyebrow="Predict · settled on-chain" title={<>Predict the <GoldShine>next print.</GoldShine></>}
        sub="Bet YES or NO on every monthly data release. Prices come from the pm-AMM, and the oracle settles each market when the number is published." />
      <BigStats items={[
        { label: "Open markets", value: open.length },
        { label: "Total volume", value: all.reduce((x, m) => x + m.volume, 0), prefix: "$", compact: true, decimals: 2 },
        { label: "Ending this week", value: open.filter((m) => m.expiryTs <= weekEnd).length },
        { label: "Resolved this month", value: resolvedMonth },
      ]} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          {/* featured market (hero) */}
          {cat === "trending" && hero && (
            <button onClick={() => setSelected(hero.key)} className="grid w-full gap-5 rounded-[22px] border border-line bg-white p-6 text-left shadow-[0_20px_60px_-30px_rgba(232,170,182,0.45)] md:grid-cols-[1fr_auto]">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  {heroT && <MarketIcon t={heroT} size={48} />}
                  <div><div className="text-xs font-semibold uppercase tracking-[1.2px] text-[#b9707f]">Featured · {left(hero.expiryTs - now)}</div>
                    <div className="text-2xl font-bold leading-snug">{question(hero, label(heroT))}</div></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {featured.slice(1).map((m) => { const t = tileOfFeed.get(m.feed); return (
                    <span key={m.key} onClick={(e) => { e.stopPropagation(); setSelected(m.key); }} className="flex items-center gap-2 rounded-full bg-[#f8f1e7] px-3 py-1.5 text-sm">
                      {t && <MarketIcon t={t} size={18} />}{label(t)} <b className="num">{Math.round(m.pYes * 100)}%</b>
                    </span>
                  ); })}
                </div>
                <div className="text-sm text-muted num">{usd(hero.volume)} Vol. · vs {heroT?.unit === "USD" ? usd(hero.refValue) : hero.refValue.toLocaleString("en-US", { maximumFractionDigits: 2 })}</div>
              </div>
              <div className="flex flex-col items-center justify-center gap-3">
                <Gauge p={hero.pYes} size={150} />
                <div className="grid w-full grid-cols-2 gap-2">
                  <span className="rounded-xl bg-up/10 px-4 py-2.5 text-center text-sm font-semibold text-up">Yes {cents(hero.pYes)}</span>
                  <span className="rounded-xl bg-down/10 px-4 py-2.5 text-center text-sm font-semibold text-down">No {cents(1 - hero.pYes)}</span>
                </div>
              </div>
            </button>
          )}

          {/* market list (Kalshi-style): one row per feed and round, one line per outcome */}
          {layout === "list" && shown.length > 0 && (
            <div className="overflow-hidden rounded-[22px] border border-line bg-white">
              {groupRows(shown).map((g) => {
                const t = tileOfFeed.get(g[0].feed);
                const m0 = g[0];
                const live = !m0.resolved && m0.expiryTs > now;
                const lines = g.length === 1
                  ? [{ m: m0, yes: true, label: "Yes", p: m0.pYes }, { m: m0, yes: false, label: "No", p: 1 - m0.pYes }]
                  : g.map((m) => ({ m, yes: true, label: m.strikeBps === 0 ? "Up at all" : `Up ≥ ${(m.strikeBps / 100).toFixed(2)}%`, p: m.pYes }));
                const active = g.some((m) => m.key === selected);
                return (
                  <div key={`${m0.feed}-${m0.roundTarget}`} className={`grid gap-4 border-b border-line/70 px-5 py-4 last:border-0 md:grid-cols-[minmax(0,1fr)_minmax(0,420px)_auto] ${active ? "bg-[#fcf1f1]" : "hover:bg-[#fdf7f2]"}`}>
                    <button onClick={() => setSelected(m0.key)} className="flex items-start gap-3 text-left">
                      {t ? <MarketIcon t={t} size={44} /> : <span className="h-11 w-11 rounded-xl bg-[#f8f1e7]" />}
                      <span className="min-w-0">
                        <span className="block font-bold leading-snug">{label(t)} {t?.kind === "rent" ? "rent" : isOther(t) ? "" : "home price"} · next print <span style={{ color: "#8a6a38" }}>round {m0.roundTarget}</span></span>
                        <span className="mt-0.5 flex items-center gap-2 text-sm text-muted">
                          {live && <span className="text-[11px] font-bold tracking-wide text-[#cb4e4e]">● LIVE</span>}
                          {isOther(t) ? "Real-World" : t?.kind === "rent" ? "Rents" : "Housing"}
                        </span>
                        <span className="mt-0.5 flex gap-4 text-sm num"><span className="text-[#b9707f]">{m0.resolved ? "Resolved" : left(m0.expiryTs - now)}</span><span className="text-muted">{usd(g.reduce((x, m) => x + m.volume, 0))} vol</span></span>
                      </span>
                    </button>
                    <div className="space-y-2.5">
                      {lines.map((l) => (
                        <button key={`${l.m.key}-${l.yes}`} onClick={() => setSelected(l.m.key)} className="grid w-full grid-cols-[1fr_56px_72px] items-center gap-3 text-left">
                          <span>
                            <span className="block text-[15px]">{l.label}</span>
                            <span className="mt-1 block h-[2px] rounded" style={{ width: `${Math.max(8, l.p * 100)}%`, background: l.yes ? "#17865b" : "#cb4e4e" }} />
                          </span>
                          <span className="num text-right text-xs text-muted">{l.m.resolved ? "" : `${(1 / Math.max(0.01, l.p)).toFixed(2)}x`}</span>
                          <span className={`num rounded-full border py-1.5 text-center text-sm font-bold ${l.yes ? "border-up/30 text-up" : "border-down/30 text-down"}`}>{Math.round(l.p * 100)}%</span>
                        </button>
                      ))}
                    </div>
                    <div className="flex items-start gap-1 md:flex-col">
                      {!m0.resolved && <button onClick={() => toggleLeg(m0, true)} title="Add to parlay" className={`grid h-8 w-8 place-items-center rounded-full border text-lg leading-none ${legs[m0.key] !== undefined ? "border-[#af8e5b] bg-[#f8f1e7] text-[#8a6a38]" : "border-line text-muted hover:text-text"}`}>{legs[m0.key] !== undefined ? "✓" : "+"}</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* market grid (cards) */}
          {shown.length === 0 ? <p className="rounded-[22px] border border-line bg-white p-10 text-center text-muted">No markets here yet.</p> : layout === "grid" && (
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {shown.map((m) => {
                const t = tileOfFeed.get(m.feed);
                const leg = legs[m.key];
                const active = selected === m.key;
                return (
                  <div key={m.key} className={`flex flex-col rounded-[18px] border bg-white p-4 transition hover:shadow-[0_14px_40px_-20px_rgba(138,106,56,0.35)] ${active ? "border-[#af8e5b] shadow-[0_14px_40px_-20px_rgba(232,170,182,0.7)]" : "border-line"}`}>
                    <button onClick={() => setSelected(m.key)} className="flex min-h-[64px] items-start gap-3 text-left">
                      {t ? <MarketIcon t={t} size={40} /> : <span className="h-10 w-10 rounded-xl bg-[#f8f1e7]" />}
                      <span className="line-clamp-2 flex-1 text-[15px] font-semibold leading-snug">{question(m, label(t))}</span>
                      {m.resolved
                        ? <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${m.voided ? "bg-[#f8f1e7] text-muted" : m.outcomeYes ? "bg-up/10 text-up" : "bg-down/10 text-down"}`}>{m.voided ? "VOID" : m.outcomeYes ? "YES" : "NO"}</span>
                        : <Gauge p={m.pYes} size={58} />}
                    </button>
                    {!m.resolved && (
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button onClick={() => setSelected(m.key)} className="rounded-xl bg-up/10 py-2.5 text-sm font-semibold text-up transition hover:bg-up hover:text-white">Yes</button>
                        <button onClick={() => setSelected(m.key)} className="rounded-xl bg-down/10 py-2.5 text-sm font-semibold text-down transition hover:bg-down hover:text-white">No</button>
                      </div>
                    )}
                    <div className="mt-3 flex items-center gap-3 text-xs text-muted num">
                      <span>{usd(m.volume)} Vol.</span>
                      <span>{m.resolved ? "Resolved" : left(m.expiryTs - now)}</span>
                      {!m.resolved && (
                        <span className="ml-auto flex gap-1">
                          <button onClick={() => toggleLeg(m, true)} title="Add YES leg to parlay" className={`rounded-full px-2 py-0.5 ${leg === true ? "bg-[#2b2118] text-[#f8f1e7]" : "hover:bg-[#f8f1e7]"}`}>{leg === true ? "✓" : "+"} Y</button>
                          <button onClick={() => toggleLeg(m, false)} title="Add NO leg to parlay" className={`rounded-full px-2 py-0.5 ${leg === false ? "bg-[#2b2118] text-[#f8f1e7]" : "hover:bg-[#f8f1e7]"}`}>{leg === false ? "✓" : "+"} N</button>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between text-sm">
              <span className="num text-muted">{(page - 1) * PAGE + 1}–{Math.min(page * PAGE, list.length)} of {list.length}</span>
              <div className="flex gap-1">
                <button className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs disabled:opacity-40" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                <button className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs disabled:opacity-40" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            </div>
          )}

          {/* activity */}
          {s && act.data && (act.data.shares.length > 0 || act.data.parlays.length > 0) && (
            <ListCard minWidth={560} cols={[{ label: "Your bets" }, { label: "Holding", align: "right" }, { label: "", align: "right" }]}>
              {act.data.shares.map((x) => {
                const m = byKey.get(x.market);
                const t = m ? tileOfFeed.get(m.feed) : undefined;
                return (
                  <tr key={x.market} className={rowCls(selected === x.market)} onClick={() => setSelected(x.market)}>
                    <td className="px-5 py-3"><AssetCell t={t} size={30} title={<span className="text-sm">{m ? question(m, label(t)) : x.market.slice(0, 8)}</span>} /></td>
                    <td className="px-5 py-3 text-right num text-xs">{x.yes > 0 && `${x.yes.toFixed(2)} YES`} {x.no > 0 && `${x.no.toFixed(2)} NO`}</td>
                    <td className="px-5 py-3 text-right"><span className="rounded-full bg-[#f8f1e7] px-3 py-1 text-xs font-semibold text-[#8a6a38]">{m?.resolved ? "Redeem" : "Sell"}</span></td>
                  </tr>
                );
              })}
              {act.data.parlays.map((p) => {
                const done = p.legs.every((k) => byKey.get(k)?.resolved);
                return (
                  <tr key={p.key} className="border-b border-line/70 last:border-0">
                    <td className="px-5 py-3 text-sm">{p.n}-leg parlay · stake {usd(p.stake)}</td>
                    <td className="px-5 py-3 text-right num text-xs">pays {usd(p.payout, 2)}</td>
                    <td className="px-5 py-3 text-right">{p.settled ? <span className="text-xs text-muted">Settled</span> : done
                      ? <button disabled={busy === p.key} onClick={() => settleParlay(p)} className="rounded-full px-3 py-1 text-xs font-semibold text-[#2b2118]" style={{ background: CTA_GRAD }}>{busy === p.key ? "Settling…" : "Settle"}</button>
                      : <span className="text-xs text-muted">{p.legs.filter((k) => byKey.get(k)?.resolved).length}/{p.n} resolved</span>}</td>
                  </tr>
                );
              })}
            </ListCard>
          )}
          {/* how it works */}
          <section className="rounded-[22px] border border-line bg-white">
            <button onClick={() => setHowOpen((o) => !o)} className="flex w-full items-center justify-between px-5 py-4 text-left font-semibold" aria-expanded={howOpen}>
              How it works <span aria-hidden>{howOpen ? "−" : "+"}</span>
            </button>
            {howOpen && (
              <ul className="space-y-2 px-5 pb-5 text-sm text-muted">
                <li><b className="text-text">Pricing:</b> Paradigm&apos;s pm-AMM quotes every market. Its liquidity shrinks as the print nears, so prices settle as the number becomes knowable.</li>
                <li><b className="text-text">Settlement:</b> the 3-of-5 oracle council publishes the print on-chain; each winning share pays $1, and trading closes when the print lands.</li>
                <li><b className="text-text">Void:</b> if a print never arrives, the market is voided and every share redeems at $0.50.</li>
                <li><b className="text-text">Parlays:</b> 2–4 legs on different feeds, 3% house edge, payout capped at {MAX_MULT}× stake. Legs are priced at the less favourable of reference and live price.</li>
              </ul>
            )}
          </section>
        </div>

        {/* right column: buy card + parlay slip */}
        <aside className="space-y-4 xl:sticky xl:top-[136px]">
          {sel ? (
            <PmCard key={sel.key} m={sel} city={label(selTile)} unit={selTile?.unit ?? "USD"} />
          ) : hero ? (
            <PmCard key={hero.key} m={hero} city={label(heroT)} unit={heroT?.unit ?? "USD"} />
          ) : null}

          <div className="rounded-[22px] border border-line bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Parlay slip</h2>
              {picked.length > 0 && <button onClick={() => setLegs({})} className="text-xs text-muted hover:text-text">Clear</button>}
            </div>
            {picked.length === 0 ? <p className="mt-2 text-sm text-muted">Add 2–4 legs with “+” on any market. Legs on the same feed are blocked: they move together.</p> : (
              <>
                <ul className="mt-3 space-y-2 text-sm">
                  {picked.map((m) => (
                    <li key={m.key} className="flex items-center gap-2">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${legs[m.key] ? "bg-up/15 text-up" : "bg-down/15 text-down"}`}>{legs[m.key] ? "YES" : "NO"}</span>
                      <span className="flex-1 truncate">{label(tileOfFeed.get(m.feed))}</span>
                      <span className="num text-xs text-muted">{cents(legs[m.key] ? m.pYes : 1 - m.pYes)}</span>
                      <button onClick={() => toggleLeg(m, legs[m.key])} className="text-muted hover:text-text" aria-label="Remove leg">✕</button>
                    </li>
                  ))}
                </ul>
                <div className="mt-4"><AmountBox value={stake} onChange={(v) => setStake(Math.max(1, v))} sub="Stake" /></div>
                <div className="mt-3"><InfoRows rows={[
                  { label: "Combined odds", value: `${odds.toFixed(2)}×` },
                  { label: "House edge", value: "3%" },
                  { label: "To win", value: <span className="text-2xl" style={{ color: "#8a6a38" }}>{usd(payout, 2)}</span> },
                ]} /></div>
                {sameFeed && <p className="mt-2 text-xs text-down">Two legs share a feed. Remove one.</p>}
                <div className="mt-4"><Cta busy={busy === "parlay"} disabled={!s || picked.length < 2 || sameFeed} onClick={placeParlay}>
                  {!s ? "Connect a wallet" : picked.length < 2 ? "Add at least 2 legs" : `Place ${picked.length}-leg parlay`}
                </Cta></div>
                <p className="mt-2 text-[11px] text-muted">Payout capped at {MAX_MULT}× stake. Legs are priced from the reference price, at the less favourable of reference and live.</p>
              </>
            )}
            <div className="mt-2"><Notice msg={msg} /></div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Group markets by feed + target round, keeping first-seen order; strikes ascend inside a group. */
function groupRows(ms: PmView[]): PmView[][] {
  const by = new Map<string, PmView[]>();
  for (const m of ms) { const k = `${m.feed}-${m.roundTarget}`; if (!by.has(k)) by.set(k, []); by.get(k)!.push(m); }
  return [...by.values()].map((g) => g.sort((a, b) => a.strikeBps - b.strikeBps));
}

/** Polymarket-style half-ring chance gauge. */
function Gauge({ p, size }: { p: number; size: number }) {
  const r = 40, c = Math.PI * r, pct = Math.round(p * 100);
  const color = p >= 0.5 ? "#17865b" : p >= 0.25 ? "#af8e5b" : "#cb4e4e";
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size * 0.62 }}>
      <svg viewBox="0 0 100 58" className="h-full w-full" aria-hidden>
        <path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke="#f3e6df" strokeWidth="9" strokeLinecap="round" />
        <path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} />
      </svg>
      <span className="absolute inset-x-0 bottom-0 text-center leading-none">
        <span className="num block font-bold" style={{ fontSize: size * 0.2 }}>{pct}%</span>
        <span className="block text-muted" style={{ fontSize: Math.max(9, size * 0.1) }}>chance</span>
      </span>
    </span>
  );
}
