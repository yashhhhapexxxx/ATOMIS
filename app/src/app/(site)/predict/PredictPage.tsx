"use client";
import { Check, Plus, TrendUp, X } from "@phosphor-icons/react";
// /predict: every print market in one place, laid out like a prediction-market exchange:
// category bar, featured market, grid of chance cards (Yes / No), and a sticky buy card + parlay slip.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BN, fx, humanError, num, pda, programs, PublicKey, withTimeout } from "@/chain";
import { useResults, type ResultRow } from "@/lib/results";
import { useTiles, usd, type Tile } from "@/lib/data";
import { category, cents, label, isOther, left, pmStatus, question, useNow, usePmMarkets, type PmView } from "@/lib/pm";
import PmCard from "@/components/PmCard";
import PmGauge from "@/components/PmGauge";
import PmInfoCard from "@/components/PmInfoCard";
import MarketIcon from "@/components/MarketIcon";
import { PageHead, AmountBox, AssetCell, BigStats, CTA_GRAD, Cta, InfoRows, ListCard, Notice, rowCls } from "@/components/kit";
import { cuIx, SYS, TOKEN, useRefresh, useSigner } from "@/lib/wallet";
import { poll } from "@/lib/poll";
import { PmPrintBanner } from "@/components/PrintBanners";

const EDGE = 0.03, MAX_MULT = 25, MIN_LEG_P = 0.05;
const FEATURED = ["MIAMI-HOME", "SF-HOME", "NYC-HOME"];
type Tab = "ending" | "trending" | "new" | "resolved";
type Group = "housing" | "other" | "all";

/* eslint-disable @typescript-eslint/no-explicit-any */
function useMyActivity() {
  const s = useSigner();
  return useQuery({
    queryKey: ["pm-activity", s?.owner.toBase58()],
    enabled: !!s, refetchInterval: poll(20_000),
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
  const router = useRouter();
  const act = useMyActivity();
  const results = useResults(s?.owner);
  const resultByMarket = useMemo(() => new Map((results.data ?? []).filter((r) => r.market).map((r) => [r.market!, r])), [results.data]);
  // when each market's payout started showing as "paying out…" (unix seconds); the Redeem fallback waits 2 minutes
  const payingSince = useRef(new Map<string, number>());
  useEffect(() => {
    const seen = payingSince.current, t = Date.now() / 1000;
    const paying = new Set((results.data ?? []).filter((r) => r.paying && r.market).map((r) => r.market!));
    paying.forEach((k) => { if (!seen.has(k)) seen.set(k, t); });
    [...seen.keys()].forEach((k) => { if (!paying.has(k)) seen.delete(k); });
  }, [results.data]);
  const redeemFallback = async (m: PmView) => {
    if (!s?.usdcAta) return;
    setBusy(m.key); setMsg(null);
    try {
      const market = new PublicKey(m.key);
      await withTimeout(s.p.predict.methods.redeem().accountsPartial({
        owner: s.owner, market, vault: new PublicKey(m.vault), shares: pda.shares(market, s.owner),
        userUsdc: s.usdcAta, tokenProgram: TOKEN,
      }).preInstructions([cuIx()]).rpc());
      setMsg({ ok: true, text: "Redeemed winning shares" });
      refresh(); act.refetch(); results.refetch();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(null); }
  };
  const [group, setGroup] = useState<Group>("all");
  const [tab, setTab] = useState<Tab>("trending");
  const [q, setQ] = useState("");
  const [mine, setMine] = useState(false);
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [howOpen, setHowOpen] = useState(false);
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
  const openMarket = (key: string) => router.push(`/predict/${key}`);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const base = all.filter(inGroup).filter((m) => (tab === "resolved" ? m.resolved : !m.resolved))
      .filter((m) => !ql || label(tileOfFeed.get(m.feed), m.tileId).toLowerCase().includes(ql) || (tileOfFeed.get(m.feed)?.id ?? "").toLowerCase().includes(ql))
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

  const open = all.filter((m) => pmStatus(m, now) === "LIVE");
  const weekEnd = now + 7 * 86400;
  const resolvedMonth = all.filter((m) => m.resolved && m.expiryTs > now - 31 * 86400).length;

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
  const aside = hero ?? list[0];
  const asideTile = aside ? tileOfFeed.get(aside.feed) : undefined;

  // the open market that closes first: its on-chain expiry is the next trading close
  const nextOpen = (pm.data ?? []).filter((m) => !m.resolved && m.expiryTs > now).sort((a, b) => a.expiryTs - b.expiryTs)[0];

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PmPrintBanner m={nextOpen} now={now} />
      {/* category bar */}
      <div className="sticky top-[72px] z-20 -mx-4 border-b border-line bg-[var(--bg)]/90 px-4 backdrop-blur-xl sm:-mx-6 sm:px-6">
        <div className="flex items-center gap-1 overflow-x-auto py-3">
          {CATS.map(([k, l, t, g]) => (
            <button key={k} onClick={() => { setTab(t); setGroup(g); }}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${cat === k ? "bg-[var(--primary)] text-[var(--on-primary)]" : "text-muted hover:text-text"}`}>
              {k === "trending" && <TrendUp size={14} className="mr-1 inline-block align-[-2px]" aria-hidden />}{l}
            </button>
          ))}
          {s && <button onClick={() => setMine(!mine)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${mine ? "bg-[var(--predict-tint)] text-[var(--predict)]" : "text-muted hover:text-text"}`}>My bets</button>}
          <div className="ml-auto flex shrink-0 rounded-full border border-line bg-surface p-1 text-xs font-semibold">
            {(["list", "grid"] as const).map((k) => <button key={k} onClick={() => setLayout(k)} aria-pressed={layout === k} className={`rounded-full px-3 py-1 ${layout === k ? "bg-[var(--surface-sunk)] text-text" : "text-muted"}`}>{k === "list" ? "☰ List" : "▦ Cards"}</button>)}
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets" aria-label="Search markets"
            className="w-56 shrink-0 rounded-full border border-line bg-surface px-4 py-2 text-sm" />
        </div>
      </div>

      <PageHead eyebrow="Predict · settled on-chain" title="Predict the next print."
        sub="YES or NO on every monthly housing print." />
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
            <button onClick={() => openMarket(hero.key)} className="grid w-full gap-5 pf-card p-6 text-left md:grid-cols-[1fr_auto]">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  {heroT && <MarketIcon t={heroT} size={48} />}
                  <div><div className="text-xs font-semibold tracking-[1.2px] text-[var(--predict)]">Featured · {pmStatus(hero, now) === "LIVE" ? left(hero.expiryTs - now) : "CLOSED"}</div>
                    <div className="text-2xl font-medium leading-snug">{question(hero, label(heroT, hero.tileId))}</div></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {featured.slice(1).map((m) => { const t = tileOfFeed.get(m.feed); return (
                    <span key={m.key} onClick={(e) => { e.stopPropagation(); openMarket(m.key); }} className="flex items-center gap-2 rounded-full bg-[var(--surface-sunk)] px-3 py-1.5 text-sm">
                      {t && <MarketIcon t={t} size={18} />}{label(t, m.tileId)} <b className="num">{Math.round(m.pYes * 100)}%</b>
                    </span>
                  ); })}
                </div>
                <div className="text-sm text-muted num">{usd(hero.volume)} Vol. · vs {heroT?.unit === "USD" ? usd(hero.refValue) : hero.refValue.toLocaleString("en-US", { maximumFractionDigits: 2 })}</div>
              </div>
              <div className="flex flex-col items-center justify-center gap-3">
                <PmGauge p={hero.pYes} size={150} />
                <div className="grid w-full grid-cols-2 gap-2">
                  <span className="rounded-xl bg-up/10 px-4 py-3 text-center text-sm font-semibold text-up">Yes {cents(hero.pYes)}</span>
                  <span className="rounded-xl bg-down/10 px-4 py-3 text-center text-sm font-semibold text-down">No {cents(1 - hero.pYes)}</span>
                </div>
              </div>
            </button>
          )}

          {/* market list (Kalshi-style): one row per market; click opens /predict/[key] */}
          {layout === "list" && shown.length > 0 && (
            <div className="overflow-hidden pf-card">
              {shown.map((m) => {
                const t = tileOfFeed.get(m.feed);
                const status = pmStatus(m, now);
                const mult = (p: number) => `${(1 / Math.max(0.01, p)).toFixed(2)}x`;
                return (
                  <div key={m.key} className="grid items-center gap-3 border-b border-line/70 px-5 py-4 last:border-0 hover:bg-[var(--bg)] md:grid-cols-[minmax(0,1fr)_64px_120px_120px_auto]">
                    <Link href={`/predict/${m.key}`} className="flex min-w-0 items-start gap-3">
                      {t ? <MarketIcon t={t} size={44} /> : <span className="h-11 w-11 shrink-0 rounded-xl bg-[var(--surface-sunk)]" />}
                      <span className="min-w-0">
                        <span className="block font-bold leading-snug">{question(m, label(t, m.tileId))}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted">
                          {status === "LIVE" && <span className="text-[11px] font-bold text-[var(--down)]"><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-[var(--down)] align-middle" />Live</span>}
                          {status === "CLOSED" && <span className="text-[11px] font-bold text-muted">Closed</span>}
                          <span>{category(t)}</span>
                          <span className="num text-[var(--predict)]">{m.resolved ? (m.voided ? "Voided" : `Resolved ${m.outcomeYes ? "YES" : "NO"}`) : status === "CLOSED" ? "Trading closed" : left(m.expiryTs - now)}</span>
                          <span className="num">{usd(m.volume)} vol</span>
                        </span>
                      </span>
                    </Link>
                    <span className="num text-center">
                      <span className="block text-lg font-medium">{Math.round(m.pYes * 100)}%</span>
                      <span className="block text-[10px] text-muted">chance</span>
                    </span>
                    <Link href={`/predict/${m.key}`} className="num rounded-xl border border-up/30 px-3 py-2 text-center text-sm font-bold text-up hover:bg-up/10">
                      Yes {cents(m.pYes)}{!m.resolved && <span className="block text-[10px] font-normal text-muted">{mult(m.pYes)}</span>}
                    </Link>
                    <Link href={`/predict/${m.key}`} className="num rounded-xl border border-down/30 px-3 py-2 text-center text-sm font-bold text-down hover:bg-down/10">
                      No {cents(1 - m.pYes)}{!m.resolved && <span className="block text-[10px] font-normal text-muted">{mult(1 - m.pYes)}</span>}
                    </Link>
                    <div className="flex items-center justify-end gap-1">
                      {status === "LIVE" && <button onClick={() => toggleLeg(m, true)} title="Add to parlay" className={`grid h-8 w-8 place-items-center rounded-full border text-lg leading-none ${legs[m.key] !== undefined ? "border-[var(--brass)] bg-[var(--surface-sunk)] text-[var(--brass-text)]" : "border-line text-muted hover:text-text"}`}>{legs[m.key] !== undefined ? <Check size={16} weight="bold" aria-hidden /> : <Plus size={16} aria-hidden />}</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* market grid (cards) */}
          {shown.length === 0 ? <p className="pf-card p-10 text-center text-muted">
            {pm.isError ? "Could not load markets from the RPC. Try again in a moment." : mine ? "You have no bets here yet." : all.length === 0 ? "No prediction markets on this network yet." : "No markets match these filters."}
          </p> : layout === "grid" && (
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {shown.map((m) => {
                const t = tileOfFeed.get(m.feed);
                const leg = legs[m.key];
                const live = pmStatus(m, now) === "LIVE";
                return (
                  <div key={m.key} className="flex flex-col gap-2">
                    <PmInfoCard m={m} category={category(t)} city={label(t, m.tileId)} now={now} href={`/predict/${m.key}`} compact />
                    {live && (
                      <div className="flex justify-end gap-1 text-xs text-muted num">
                        <button onClick={() => toggleLeg(m, true)} title="Add YES leg to parlay" className={`rounded-full px-2 py-1 ${leg === true ? "bg-[var(--primary)] text-[var(--on-primary)]" : "hover:bg-[var(--surface-sunk)]"}`}>{leg === true ? <Check size={12} weight="bold" className="inline-block align-[-2px]" aria-hidden /> : <Plus size={12} className="inline-block align-[-2px]" aria-hidden />} Y</button>
                        <button onClick={() => toggleLeg(m, false)} title="Add NO leg to parlay" className={`rounded-full px-2 py-1 ${leg === false ? "bg-[var(--primary)] text-[var(--on-primary)]" : "hover:bg-[var(--surface-sunk)]"}`}>{leg === false ? <Check size={12} weight="bold" className="inline-block align-[-2px]" aria-hidden /> : <Plus size={12} className="inline-block align-[-2px]" aria-hidden />} N</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between text-sm">
              <span className="num text-muted">{(page - 1) * PAGE + 1}–{Math.min(page * PAGE, list.length)} of {list.length}</span>
              <div className="flex gap-1">
                <button className="rounded-lg border border-line bg-surface px-3 py-2 text-xs disabled:opacity-40" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                <button className="rounded-lg border border-line bg-surface px-3 py-2 text-xs disabled:opacity-40" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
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
                  <tr key={x.market} className={rowCls(false)} onClick={() => openMarket(x.market)}>
                    <td className="px-5 py-3"><AssetCell t={t} size={30} title={<span className="text-sm">{m ? question(m, label(t, m?.tileId)) : x.market.slice(0, 8)}</span>} /></td>
                    <td className="px-5 py-3 text-right num text-xs">{x.yes > 0 && `${x.yes.toFixed(2)} YES`} {x.no > 0 && `${x.no.toFixed(2)} NO`}</td>
                    <td className="px-5 py-3 text-right">
                      <BetStatus m={m} row={resultByMarket.get(x.market)} now={now} since={payingSince.current.get(x.market)}
                        busy={busy === x.market} onRedeem={() => m && redeemFallback(m)} />
                    </td>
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
                      ? <button disabled={busy === p.key} onClick={() => settleParlay(p)} className="rounded-full px-3 py-1 text-xs font-semibold text-[var(--dark)]" style={{ background: CTA_GRAD }}>{busy === p.key ? "Settling…" : "Settle"}</button>
                      : <span className="text-xs text-muted">{p.legs.filter((k) => byKey.get(k)?.resolved).length}/{p.n} resolved</span>}</td>
                  </tr>
                );
              })}
            </ListCard>
          )}
          {/* how it works */}
          <section className="pf-card">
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
          {aside && <PmCard key={aside.key} m={aside} city={label(asideTile, aside.tileId)} unit={asideTile?.unit ?? "USD"} />}

          <div className="pf-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium">Parlay slip</h2>
              {picked.length > 0 && <button onClick={() => setLegs({})} className="text-xs text-muted hover:text-text">Clear</button>}
            </div>
            {picked.length === 0 ? <p className="mt-2 text-sm text-muted">Add 2–4 legs with “+” on any market. Legs on the same feed are blocked: they move together.</p> : (
              <>
                <ul className="mt-3 space-y-2 text-sm">
                  {picked.map((m) => (
                    <li key={m.key} className="flex items-center gap-2">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${legs[m.key] ? "bg-up/15 text-up" : "bg-down/15 text-down"}`}>{legs[m.key] ? "YES" : "NO"}</span>
                      <span className="flex-1 truncate">{label(tileOfFeed.get(m.feed), m.tileId)}</span>
                      <span className="num text-xs text-muted">{cents(legs[m.key] ? m.pYes : 1 - m.pYes)}</span>
                      <button onClick={() => toggleLeg(m, legs[m.key])} className="text-muted hover:text-text" aria-label="Remove leg"><X size={14} aria-hidden /></button>
                    </li>
                  ))}
                </ul>
                <div className="mt-4"><AmountBox value={stake} onChange={(v) => setStake(Math.max(1, v))} sub="Stake" /></div>
                <div className="mt-3"><InfoRows rows={[
                  { label: "Combined odds", value: `${odds.toFixed(2)}×` },
                  { label: "House edge", value: "3%" },
                  { label: "To win", value: <span className="text-2xl" style={{ color: "var(--brass-text)" }}>{usd(payout, 2)}</span> },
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

/** Status of one prediction in "Your bets": won (paid or paying out), lost, void, awaiting its print, or still open. */
function BetStatus({ m, row, now, since, busy, onRedeem }: { m?: PmView; row?: ResultRow; now: number; since?: number; busy: boolean; onRedeem: () => void }) {
  const pill = "rounded-full bg-[var(--surface-sunk)] px-3 py-1 text-xs font-semibold text-[var(--brass-text)]";
  if (!m) return null;
  if (m.resolved) {
    if (!row) return <span className={pill}>Settling…</span>;
    if (row.status === "void") return <span className={pill}>Voided · $0.50</span>;
    if (row.status === "lost") return <span className={pill}>Lost −{usd(row.cost, 2)}</span>;
    if (!row.paying) return <span className={pill}>Won · paid {usd(row.payout, 2)}</span>;
    // still paying out after 2 minutes: the keeper may be down, so offer the manual redeem (same 90 s wallet timeout)
    if (since != null && now - since > 120) return <button disabled={busy} onClick={onRedeem} className={pill}>{busy ? "Redeeming…" : "Redeem"}</button>;
    return <span className={pill}>Won · paying out…</span>;
  }
  if (m.expiryTs <= now) return <span className={pill}>Awaiting print</span>;
  return <span className={pill}>Sell</span>;
}
