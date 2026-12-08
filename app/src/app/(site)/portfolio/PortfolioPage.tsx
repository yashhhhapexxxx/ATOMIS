"use client";
import { Plus, ArrowRight, ArrowUpRight, ChartPieSlice, House, ShieldCheck, TrendUp } from "@phosphor-icons/react";
const ICONS: Record<string, React.ReactNode> = { markets: <TrendUp size={18} />, earn: <Plus size={18} />, predict: <ChartPieSlice size={18} /> };
// /portfolio: everything the connected wallet holds across the four programs, read on-chain.
// Layout: title card, stat strip, Overview / Assets / Analytics / Transactions, asset management links.
// Perps positions (live PnL + rent/funding), prediction shares and parlays, LP vault shares, Shield proofs
// and royalties. Gold theme. Values marked ≈ are estimates (see each row).
import Link from "next/link";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CLUSTER, connection, fx, humanError, num, pda, programs, PublicKey, RPC_URL } from "@/chain";
import { pnl } from "@/chain/math";
import { cityName, useChain, useTiles, usd, type Tile } from "@/lib/data";
import { pmStatus, question, useNow, usePmMarkets } from "@/lib/pm";
import { epochOf, shieldPda } from "@/lib/shield";
import { cuIx, SYS, TOKEN, useRefresh, useSigner, useUsdcBalance } from "@/lib/wallet";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { AssetCell, CTA_GRAD, DARK_GOLD, ListCard, Notice } from "@/components/kit";

const ConnectWallet = dynamic(() => import("@/components/ConnectWallet"), { ssr: false });

const LP_COOLDOWN = 7 * 86400;
const isOther = (t: Tile) => t.kind === "macro" || t.id === "US-DINING";
const nameOf = (t?: Tile, tileId?: string) => (!t ? (tileId || "Unknown market") : isOther(t) ? t.name.replace(/ \(CPI\)$/, "") : `${cityName(t).replace(/,.*$/, "")} ${t.kind === "rent" ? "Rent" : "House"}`);
const signed = (v: number, d = 2) => `${v >= 0 ? "+" : "−"}${usd(Math.abs(v), d)}`;
const tone = (v: number) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");

/* eslint-disable @typescript-eslint/no-explicit-any */
/** One pass over every account this wallet owns. Accounts with `owner` first are filtered by memcmp at byte 8. */
function useHoldings(owner?: PublicKey) {
  return useQuery({
    queryKey: ["wallet", "portfolio", owner?.toBase58()],
    enabled: !!owner,
    refetchInterval: 20_000,
    queryFn: async () => {
      const p = programs();
      const me = owner!.toBase58();
      const byOwner = [{ memcmp: { offset: 8, bytes: me } }];
      const [positions, lps, shares, parlays, proofs, contribs] = await Promise.all([
        p.perps.account.position.all(byOwner) as Promise<any[]>,
        p.perps.account.lpPosition.all(byOwner) as Promise<any[]>,
        p.predict.account.userShares.all(byOwner) as Promise<any[]>,
        p.predict.account.parlay.all(byOwner) as Promise<any[]>,
        (p.shield.account.ownerProof.all(byOwner) as Promise<any[]>).catch(() => []),
        // Contributor = { feed, owner, … }: owner sits at byte 8 + 32.
        (p.shield.account.contributor.all([{ memcmp: { offset: 40, bytes: me } }]) as Promise<any[]>).catch(() => []),
      ]);
      // Market accounts for funding (cum_funding) and LP totals; vault balances for LP NAV.
      const mkKeys = [...new Set([...positions, ...lps].map(({ account: a }) => a.market.toBase58()))].map((k) => new PublicKey(k));
      const mks: any[] = mkKeys.length ? await p.perps.account.market.fetchMultiple(mkKeys) : [];
      const market = new Map<string, any>(); mkKeys.forEach((k, i) => mks[i] && market.set(k.toBase58(), mks[i]));
      const vaultBal = new Map<string, number>();
      const vaultKeys = lps.map(({ account: a }) => market.get(a.market.toBase58())?.vault).filter(Boolean) as PublicKey[];
      for (let i = 0; i < vaultKeys.length; i += 100) {
        const infos = await connection.getMultipleAccountsInfo(vaultKeys.slice(i, i + 100));
        infos.forEach((info, j) => info && vaultBal.set(vaultKeys[i + j].toBase58(), Number(info.data.readBigUInt64LE(64)) / 1e6));
      }
      // Royalty claim estimates: floor(funded × count / total) for closed epochs.
      const totals = contribs.length ? ((await p.shield.account.epochTotals.fetchMultiple(
        contribs.map(({ account: c }) => shieldPda.epochTotals(c.feed, num(c.epoch))))) as any[]) : [];
      return {
        positions: positions.map(({ publicKey, account: a }) => {
          const mk = market.get(a.market.toBase58());
          const size = fx(a.size);
          // cum funding is in RATE (1e9) units per unit notional; longs pay when positive.
          const owed = mk ? ((num(mk.cumFunding) - num(a.cumEntry)) / 1e9) * size * (a.isLong ? 1 : -1) : 0;
          return { key: publicKey.toBase58(), market: a.market.toBase58(), isLong: !!a.isLong, size, entry: fx(a.entry), collateral: fx(a.collateral), funding: -owed, opened: num(a.openedAt) };
        }),
        lps: lps.map(({ account: a }) => {
          const mk = market.get(a.market.toBase58());
          const bal = mk ? vaultBal.get(mk.vault.toBase58()) ?? 0 : 0;
          const nav = Math.max(0, bal - (mk ? fx(mk.totalCollateral) : 0));
          const total = mk ? Number(mk.lpShares.toString()) : 0;
          const mine = Number(a.shares.toString());
          return { market: a.market.toBase58(), shares: mine, value: total > 0 ? (mine / total) * nav : 0, unlockAt: num(a.lastDepositTs) + LP_COOLDOWN };
        }).filter((x) => x.shares > 0),
        shares: shares.map(({ account: a }) => ({ market: a.market.toBase58(), yes: fx(a.yes), no: fx(a.no) })).filter((x) => x.yes + x.no > 0),
        parlays: parlays.map(({ publicKey, account: a }) => ({
          key: publicKey.toBase58(), n: num(a.n), legs: (a.legs as any[]).slice(0, num(a.n)).map((k) => k.toBase58()),
          picks: (a.picks as boolean[]).slice(0, num(a.n)), stake: fx(a.stake), payout: fx(a.payout), settled: !!a.settled,
        })),
        proofs: proofs.map(({ account: a }) => ({
          feed: a.feed.toBase58(), lo: fx(a.lo), hi: fx(a.hi), notional: fx(a.shieldNotional), points: num(a.dataPoints), created: num(a.createdAt),
        })),
        royalties: contribs.map(({ account: c }, i) => {
          const t = totals[i];
          const share = t && num(t.totalSubmissions) > 0 ? Math.floor((num(t.funded) * num(c.count)) / num(t.totalSubmissions)) / 1e6 : 0;
          return { feed: c.feed.toBase58(), epoch: num(c.epoch), count: num(c.count), claimed: !!c.claimed, share };
        }),
      };
    },
  });
}
/* eslint-enable @typescript-eslint/no-explicit-any */

type View = "overview" | "assets" | "analytics" | "tx";

export default function PortfolioPage() {
  const s = useSigner();
  const tiles = useTiles();
  const chain = useChain();
  const pm = usePmMarkets();
  const bal = useUsdcBalance();
  const refresh = useRefresh();
  const h = useHoldings(s?.owner);
  const [view, setView] = useState<View>("overview");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const now = useNow();
  const epochNow = epochOf(now);

  const tileById = useMemo(() => new Map((tiles.data?.tiles ?? []).map((t) => [t.id, t])), [tiles.data]);
  const liveByMarket = useMemo(() => new Map(Object.values(chain.data?.live ?? {}).map((m) => [m.market, m])), [chain.data]);
  const tileByFeed = useMemo(() => {
    const m = new Map<string, Tile>();
    for (const t of tiles.data?.tiles ?? []) m.set(pda.feed(t.id).toBase58(), t);
    return m;
  }, [tiles.data]);
  const pmByKey = useMemo(() => new Map((pm.data ?? []).map((m) => [m.key, m])), [pm.data]);

  const perps = (h.data?.positions ?? []).map((p) => {
    const m = liveByMarket.get(p.market);
    const upnl = m ? pnl(p.isLong, p.size, p.entry, m.mark) : 0;
    return { ...p, m, t: m ? tileById.get(m.tile) : undefined, upnl, equity: p.collateral + upnl + p.funding, lev: p.size / Math.max(1e-9, p.collateral) };
  }).sort((a, b) => b.size - a.size);
  const preds = (h.data?.shares ?? []).map((x) => {
    const m = pmByKey.get(x.market);
    const pYes = m ? (m.voided ? 0.5 : m.pYes) : 0;
    return { ...x, m, t: m ? tileByFeed.get(m.feed) : undefined, value: x.yes * pYes + x.no * (1 - pYes) };
  }).sort((a, b) => b.value - a.value);
  const openParlays = (h.data?.parlays ?? []).filter((p) => !p.settled);
  const lps = (h.data?.lps ?? []).map((x) => { const m = liveByMarket.get(x.market); return { ...x, m, t: m ? tileById.get(m.tile) : undefined }; });
  const proofs = (h.data?.proofs ?? []).map((x) => ({ ...x, t: tileByFeed.get(x.feed) }));
  const royalties = (h.data?.royalties ?? []).map((x) => ({ ...x, t: tileByFeed.get(x.feed) }));

  const perpsEq = perps.reduce((x, p) => x + p.equity, 0);
  const predEq = preds.reduce((x, p) => x + p.value, 0) + openParlays.reduce((x, p) => x + p.stake, 0);
  const lpEq = lps.reduce((x, p) => x + p.value, 0);
  const cash = bal.data ?? 0;
  const equity = cash + perpsEq + predEq + lpEq;
  const upnl = perps.reduce((x, p) => x + p.upnl, 0);
  const funding = perps.reduce((x, p) => x + p.funding, 0);
  const claimable = royalties.filter((r) => !r.claimed && r.epoch < epochNow).reduce((x, r) => x + r.share, 0);

  const run = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); refresh(); h.refetch(); }
    catch (e) { setMsg({ ok: false, text: humanError(e) }); }
    finally { setBusy(null); }
  };
  const closePos = (p: (typeof perps)[number]) => s?.usdcAta && p.m && run(p.key, () => {
    const market = new PublicKey(p.market);
    return s.p.perps.methods.closePosition().accountsPartial({
      owner: s.owner, market, feed: new PublicKey(p.m!.feed), vault: new PublicKey(p.m!.vault), position: pda.pos(market, s.owner, p.isLong),
      ownerUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
    }).rpc();
  }, `Closed ${p.isLong ? "long" : "short"} on ${nameOf(p.t)}`);
  const redeem = (x: (typeof preds)[number]) => s?.usdcAta && x.m && run(x.market, () => {
    const market = new PublicKey(x.market);
    return s.p.predict.methods.redeem().accountsPartial({
      owner: s.owner, market, vault: new PublicKey(x.m!.vault), shares: pda.shares(market, s.owner), userUsdc: s.usdcAta, tokenProgram: TOKEN,
    }).preInstructions([cuIx()]).rpc();
  }, "Redeemed");
  const claim = (r: (typeof royalties)[number]) => s?.usdcAta && run(`${r.feed}-${r.epoch}`, () => {
    const feed = new PublicKey(r.feed);
    return s.p.shield.methods.claimRoyalties(r.epoch).accountsPartial({
      owner: s.owner, feed, pool: shieldPda.pool(feed), vault: shieldPda.vault(feed),
      contributor: shieldPda.contributor(feed, s.owner, r.epoch), epochTotals: shieldPda.epochTotals(feed, r.epoch),
      ownerUsdc: s.usdcAta, tokenProgram: TOKEN,
    }).rpc();
  }, `Claimed ${usd(r.share, 2)} in data royalties`);

  // ---- derived numbers for the dashboard ----
  const deposits = perps.reduce((x, p) => x + p.collateral, 0) + lps.reduce((x, p) => x + p.value, 0) + predEq;
  const earnings = upnl + funding;
  const yieldYr = perps.reduce((x, p) => x + (p.m ? (p.isLong ? p.m.longApr : -p.m.longApr) * p.size : 0), 0);
  // health: worst position's margin vs the 10% maintenance requirement, mapped to 0–100
  const health = perps.length ? Math.round(Math.min(...perps.map((p) => Math.max(0, Math.min(100, ((p.equity / Math.max(1e-9, 0.1 * p.size)) - 1) / 9 * 100))))) : null;
  const exposure = [...perps.map((p) => ({ k: p.key, name: nameOf(p.t, p.m?.tile), v: p.size, long: p.isLong }))].sort((a, b) => b.v - a.v).slice(0, 12);
  const alloc = [
    { k: "Wallet USDC", v: cash, c: "var(--line)" },
    { k: "Perps", v: Math.max(0, perpsEq), c: "var(--brass)" },
    { k: "Predictions", v: predEq, c: "var(--predict)" },
    { k: "LP vaults", v: lpEq, c: "var(--dark)" },
  ];
  const allocTotal = alloc.reduce((x, a) => x + a.v, 0);

  return (
    <div className="mx-auto max-w-[1180px] space-y-5">
      {/* 1. title card */}
      <section className="rounded-[22px] border border-line bg-surface px-6 py-5">
        <h1 className="text-2xl font-extrabold tracking-tight">Your Portfolio</h1>
        <p className="mt-1 text-sm text-muted">{s ? `${s.owner.toBase58().slice(0, 4)}…${s.owner.toBase58().slice(-4)} · perps, predictions, vaults and Shield in one place.` : "Connect your wallet to view your portfolio."}</p>
      </section>

      {/* 2. stat strip */}
      <section className="grid gap-3 rounded-[22px] border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        <StripStat label="Collateral in open positions" value={s ? usd(deposits, 2) : "$0"} sub={s ? `wallet USDC ${usd(cash, 2)}` : undefined} />
        <StripStat label="Your earnings" value={`${earnings >= 0 ? "+" : "−"}${usd(Math.abs(earnings), 2)}`} tone={earnings >= 0 ? "up" : "down"} sub="PnL + rent, unrealised" />
        <StripStat label="Projected annual yield" value={`${yieldYr >= 0 ? "" : "−"}${usd(Math.abs(yieldYr), 2)}/yr`} tone={yieldYr >= 0 ? "up" : "down"} sub="projection at the current funding rate" />
        <div className="rounded-2xl bg-[var(--bg)] px-4 py-3">
          <div className="text-[11px] font-semibold tracking-[1.2px] text-muted">Position health</div>
          <div className="mt-2 flex items-center gap-3">
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--predict-tint)]"><div className="h-full rounded-full" style={{ width: `${health ?? 0}%`, background: (health ?? 100) < 30 ? "var(--down)" : CTA_GRAD }} /></div>
            <span className="num text-sm font-bold">{health == null ? "—" : health}</span>
          </div>
        </div>
      </section>

      {!s ? (
        <section className="rounded-[22px] border border-line bg-surface p-12 text-center">
          <p className="text-muted">Nothing is stored by us. Everything here is read from the chain.</p>
          <div className="mt-4 flex justify-center"><ConnectWallet /></div>
        </section>
      ) : (
        <>
          {/* 3. tabs */}
          <nav className="flex gap-1 rounded-2xl border border-line bg-surface p-2" aria-label="Portfolio views">
            {([["overview", "Overview"], ["assets", "Assets"], ["analytics", "Analytics"], ["tx", "Transactions"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setView(k)} className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${view === k ? "bg-[var(--primary)] text-[var(--on-primary)]" : "text-muted hover:text-text"}`}>{l}</button>
            ))}
            {h.isFetching && <span className="ml-auto self-center pr-2 text-xs text-muted">Refreshing…</span>}
          </nav>

          <Notice msg={msg} />
          {h.isLoading && <p className="rounded-xl bg-[var(--bg)] px-4 py-2 text-sm text-muted">Reading your positions from the chain…</p>}
          {h.isError && <p className="rounded-xl bg-[var(--predict-tint)] px-4 py-2 text-sm text-down">Could not read the chain: {humanError(h.error)}</p>}

          {view === "overview" && (
            <>
              {/* dashboard KPI cards */}
              <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <Kpi dark label="Account value" value={usd(equity, 2)} sub="wallet USDC + open positions ≈" bars={alloc.map((a) => a.v)} />
                <Kpi label="Unrealised PnL" value={`${upnl >= 0 ? "+" : "−"}${usd(Math.abs(upnl), 2)}`} tone={upnl >= 0 ? "up" : "down"} sub={`${perps.length} open perp${perps.length === 1 ? "" : "s"}`} />
                <Kpi label="Rent & funding" value={`${funding >= 0 ? "+" : "−"}${usd(Math.abs(funding), 4)}`} tone={funding >= 0 ? "up" : "down"} sub="received (+) or paid (−)" />
                <Kpi label="Claimable royalties" value={usd(claimable, 2)} sub="Shield data, closed epochs" />
              </section>

              <section className="grid gap-3 lg:grid-cols-[360px_minmax(0,1fr)]">
                {/* gauge card */}
                <div className="rounded-[22px] p-6 text-white" style={{ background: DARK_GOLD }}>
                  <div className="text-sm font-semibold">Position health</div>
                  <div className="mt-4 flex justify-center"><HealthGauge v={health} /></div>
                  <div className="mt-3 text-center text-sm text-white/70">{health == null ? "No open perps." : health >= 60 ? "Comfortably above maintenance margin." : health >= 30 ? "Watch your margin." : "Close to liquidation. Add margin or reduce size."}</div>
                  <Link href="/markets" className="mt-4 block text-center text-xs font-semibold text-[var(--brass-on-dark)] hover:underline">Manage positions <ArrowRight size={14} className="inline-block align-[-2px]" aria-hidden /></Link>
                </div>
                {/* exposure bars */}
                <div className="rounded-[22px] border border-line bg-surface p-6">
                  <div className="flex items-baseline justify-between"><span className="text-sm font-semibold">Exposure by market</span><span className="num text-xs text-muted">{usd(perps.reduce((x, p) => x + p.size, 0))} notional</span></div>
                  <Bars data={exposure} />
                </div>
              </section>

              <AllocationCard alloc={alloc} total={allocTotal} />
            </>
          )}

          {view === "assets" && (
            <>
              <AllocationCard alloc={alloc} total={allocTotal} />

              <Section title={`Perp positions (${perps.length})`} icon={<TrendUp size={16} aria-hidden />} tone="var(--up)" empty={perps.length === 0} emptyText="No open perps." emptyHref="/markets" emptyCta="Browse markets">
                <ListCard minWidth={880} cols={[{ label: "Market" }, { label: "Side" }, { label: "Size", align: "right" }, { label: "Entry → Mark", align: "right" }, { label: "PnL", align: "right" }, { label: "Rent / funding", align: "right" }, { label: "Margin", align: "right" }, { label: "" }]}>
                  {perps.map((p) => (
                    <tr key={p.key} className="border-b border-line/70 last:border-0">
                      <td className="px-5 py-4"><Link href={p.m ? `/markets?m=${encodeURIComponent(p.m.tile)}` : "#"}><AssetCell t={p.t} title={nameOf(p.t, p.m?.tile)} sub={p.t?.id ?? p.m?.tile} size={32} /></Link></td>
                      <td className={`px-5 py-4 font-semibold ${p.isLong ? "text-up" : "text-down"}`}>{p.isLong ? "Long" : "Short"} {p.lev.toFixed(1)}×</td>
                      <td className="px-5 py-4 text-right num">{usd(p.size, 2)}</td>
                      <td className="px-5 py-4 text-right num text-muted">{usd(p.entry)} → <span className="text-text">{p.m ? usd(p.m.mark) : "–"}</span></td>
                      <td className={`px-5 py-4 text-right num ${tone(p.upnl)}`}>{signed(p.upnl)}</td>
                      <td className={`px-5 py-4 text-right num ${tone(p.funding)}`}>{signed(p.funding, 4)}</td>
                      <td className="px-5 py-4 text-right num">{usd(p.equity, 2)}</td>
                      <td className="px-5 py-4 text-right"><SmallBtn busy={busy === p.key} disabled={!!busy || !p.m || p.m.paused} onClick={() => closePos(p)}>{p.m?.paused ? "Paused" : "Close"}</SmallBtn></td>
                    </tr>
                  ))}
                </ListCard>
              </Section>

              <Section title={`Predictions (${preds.length + openParlays.length})`} icon={<ChartPieSlice size={16} aria-hidden />} tone="var(--predict)" empty={preds.length + openParlays.length === 0} emptyText="No prediction shares." emptyHref="/predict" emptyCta="Make a prediction">
                <ListCard minWidth={760} cols={[{ label: "Market" }, { label: "YES", align: "right" }, { label: "NO", align: "right" }, { label: "Price", align: "right" }, { label: "Value ≈", align: "right" }, { label: "Status" }, { label: "" }]}>
                  {preds.map((x) => (
                    <tr key={x.market} className="border-b border-line/70 last:border-0">
                      <td className="px-5 py-4"><AssetCell t={x.t} size={32} title={<span className="text-sm">{x.m && x.t ? question(x.m, cityName(x.t)) : nameOf(x.t, x.m?.tileId)}</span>} /></td>
                      <td className="px-5 py-4 text-right num">{x.yes.toFixed(2)}</td>
                      <td className="px-5 py-4 text-right num">{x.no.toFixed(2)}</td>
                      <td className="px-5 py-4 text-right num text-muted">{x.m ? `${(x.m.pYes * 100).toFixed(1)}¢` : "–"}</td>
                      <td className="px-5 py-4 text-right num">{usd(x.value, 2)}</td>
                      <td className="px-5 py-4 text-sm">{!x.m ? "–" : x.m.voided ? "Voided · $0.50" : x.m.resolved ? (x.m.outcomeYes ? "Resolved YES" : "Resolved NO") : pmStatus(x.m, now) === "LIVE" ? "Open" : "Closed"}</td>
                      <td className="px-5 py-4 text-right">{x.m?.resolved || x.m?.voided
                        ? <SmallBtn busy={busy === x.market} disabled={!!busy} onClick={() => redeem(x)}>Redeem</SmallBtn>
                        : <Link href="/predict" className="text-sm font-semibold text-[var(--brass-text)] hover:underline">Trade <ArrowRight size={14} className="inline-block align-[-2px]" aria-hidden /></Link>}</td>
                    </tr>
                  ))}
                  {openParlays.map((p) => (
                    <tr key={p.key} className="border-b border-line/70 last:border-0">
                      <td className="px-5 py-4 text-sm font-semibold" colSpan={4}>{p.n}-leg parlay <span className="font-normal text-muted">· {p.legs.map((l, i) => { const m = pmByKey.get(l); const t = m ? tileByFeed.get(m.feed) : undefined; return `${p.picks[i] ? "YES" : "NO"} ${nameOf(t, m?.tileId)}`; }).join(" · ")}</span></td>
                      <td className="px-5 py-4 text-right num">{usd(p.stake, 2)} → {usd(p.payout, 2)}</td>
                      <td className="px-5 py-4 text-sm">Open</td>
                      <td className="px-5 py-4 text-right"><Link href="/predict" className="text-sm font-semibold text-[var(--brass-text)] hover:underline">Settle <ArrowRight size={14} className="inline-block align-[-2px]" aria-hidden /></Link></td>
                    </tr>
                  ))}
                </ListCard>
              </Section>

              <Section title={`LP vaults (${lps.length})`} icon={<House size={16} aria-hidden />} tone="var(--brass-text)" empty={lps.length === 0} emptyText="No vault deposits." emptyHref="/earn" emptyCta="Become the house">
                <ListCard minWidth={640} cols={[{ label: "Vault" }, { label: "Your value ≈", align: "right" }, { label: "Vault OI", align: "right" }, { label: "Unlocks", align: "right" }, { label: "" }]}>
                  {lps.map((x) => (
                    <tr key={x.market} className="border-b border-line/70 last:border-0">
                      <td className="px-5 py-4"><AssetCell t={x.t} title={nameOf(x.t)} sub={x.t?.id} size={32} /></td>
                      <td className="px-5 py-4 text-right num">{usd(x.value, 2)}</td>
                      <td className="px-5 py-4 text-right num text-muted">{x.m ? usd(x.m.oiLong + x.m.oiShort) : "–"}</td>
                      <td className="px-5 py-4 text-right text-sm">{x.unlockAt <= now ? <span className="text-up">Unlocked</span> : new Date(x.unlockAt * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</td>
                      <td className="px-5 py-4 text-right"><Link href="/earn" className="text-sm font-semibold text-[var(--brass-text)] hover:underline">Manage <ArrowRight size={14} className="inline-block align-[-2px]" aria-hidden /></Link></td>
                    </tr>
                  ))}
                </ListCard>
              </Section>

              <Section title={`Shield (${proofs.length})`} icon={<ShieldCheck size={16} aria-hidden />} tone="var(--brass)" empty={proofs.length + royalties.length === 0} emptyText="No Shield proofs on this wallet." emptyHref="/shield" emptyCta="Protect a home">
                <div className="space-y-3">
                  {proofs.length > 0 && (
                    <ListCard minWidth={640} cols={[{ label: "Home market" }, { label: "Attested range", align: "right" }, { label: "Hedged", align: "right" }, { label: "Data points", align: "right" }]}>
                      {proofs.map((x) => (
                        <tr key={x.feed} className="border-b border-line/70 last:border-0">
                          <td className="px-5 py-4"><AssetCell t={x.t} title={nameOf(x.t)} sub={new Date(x.created * 1000).toLocaleDateString()} size={32} /></td>
                          <td className="px-5 py-4 text-right num">{usd(x.lo)} – {usd(x.hi)}</td>
                          <td className="px-5 py-4 text-right num">{x.notional ? usd(x.notional) : <Link href="/shield" className="text-[var(--brass-text)] hover:underline">Open hedge <ArrowRight size={14} className="inline-block align-[-2px]" aria-hidden /></Link>}</td>
                          <td className="px-5 py-4 text-right num">{x.points}</td>
                        </tr>
                      ))}
                    </ListCard>
                  )}
                  {royalties.length > 0 && (
                    <ListCard minWidth={640} cols={[{ label: "Data royalties" }, { label: "Epoch", align: "right" }, { label: "Submissions", align: "right" }, { label: "Share ≈", align: "right" }, { label: "" }]}>
                      {[...royalties].sort((a, b) => b.epoch - a.epoch).map((r) => (
                        <tr key={`${r.feed}-${r.epoch}`} className="border-b border-line/70 last:border-0">
                          <td className="px-5 py-4"><AssetCell t={r.t} title={nameOf(r.t)} size={32} /></td>
                          <td className="px-5 py-4 text-right num">{r.epoch}{r.epoch === epochNow && <span className="ml-1 text-xs text-muted">(open)</span>}</td>
                          <td className="px-5 py-4 text-right num">{r.count}</td>
                          <td className="px-5 py-4 text-right num">{usd(r.share, 2)}</td>
                          <td className="px-5 py-4 text-right">{r.claimed ? <span className="text-sm text-muted">Claimed</span>
                            : r.epoch >= epochNow ? <span className="text-sm text-muted">Next epoch</span>
                            : <SmallBtn busy={busy === `${r.feed}-${r.epoch}`} disabled={!!busy || r.share <= 0} onClick={() => claim(r)}>Claim</SmallBtn>}</td>
                        </tr>
                      ))}
                    </ListCard>
                  )}
                </div>
              </Section>
            </>
          )}

          {view === "analytics" && (
            <section className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-[22px] border border-line bg-surface p-6">
                <div className="text-sm font-semibold">Exposure by market</div>
                <Bars data={exposure} />
              </div>
              <div className="rounded-[22px] border border-line bg-surface p-6">
                <div className="text-sm font-semibold">PnL by position</div>
                <PnlBars data={perps.map((p) => ({ k: p.key, name: nameOf(p.t), v: p.upnl + p.funding }))} />
              </div>
              <div className="rounded-[22px] border border-line bg-surface p-6 lg:col-span-2">
                <div className="text-sm font-semibold">Long vs short</div>
                {(() => { const L = perps.filter((p) => p.isLong).reduce((x, p) => x + p.size, 0), S = perps.filter((p) => !p.isLong).reduce((x, p) => x + p.size, 0), T = L + S; return (
                  <>
                    <div className="mt-4 flex h-4 overflow-hidden rounded-full bg-[var(--predict-tint)]">{T > 0 && <><div className="bg-up" style={{ width: `${(L / T) * 100}%` }} /><div className="bg-down" style={{ width: `${(S / T) * 100}%` }} /></>}</div>
                    <div className="mt-2 flex justify-between text-sm num"><span className="text-up">Long {usd(L)}</span><span className="text-down">Short {usd(S)}</span></div>
                  </>
                ); })()}
              </div>
            </section>
          )}

          {view === "tx" && <Transactions owner={s.owner} />}

          {/* asset management */}
          <section className="rounded-[22px] border border-line bg-surface p-5">
            <div className="mb-3 text-sm font-semibold">Asset Management</div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[["/markets", "markets", "View all markets", "Trade homes, rents and prices"], ["/earn", "earn", "Supply to vaults", "Earn as the counterparty"], ["/predict", "predict", "Predict a print", "Yes / No on the next number"]].map(([href, ic, t, d]) => (
                <Link key={href} href={href} className="flex items-center gap-3 rounded-2xl bg-[var(--bg)] p-4 transition hover:bg-[var(--predict-tint)]">
                  <span className="grid w-6 place-items-center text-[var(--brass-text)]">{ICONS[ic]}</span>
                  <span><span className="block text-sm font-semibold">{t}</span><span className="block text-xs text-muted">{d}</span></span>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function StripStat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "up" | "down" }) {
  return (
    <div className="rounded-2xl bg-[var(--bg)] px-4 py-3">
      <div className="text-[11px] font-semibold tracking-[1.2px] text-muted">{label}</div>
      <div className={`num mt-1 text-xl font-bold ${tone === "up" ? "text-up" : tone === "down" ? "text-down" : ""}`}>{value}</div>
      {sub && <div className="text-[11px] text-muted">{sub}</div>}
    </div>
  );
}

function Kpi({ label, value, sub, tone, dark, bars }: { label: string; value: string; sub?: string; tone?: "up" | "down"; dark?: boolean; bars?: number[] }) {
  const max = Math.max(1e-9, ...(bars ?? [0]));
  return (
    <SpotlightCard theme={dark ? "dark" : "light"} spotlightColor={dark ? "rgba(224,180,92,0.25)" : "rgba(232,170,182,0.3)"} className={`rounded-[22px] p-5 ${dark ? "" : "border border-line"}`}
      style={dark ? { background: DARK_GOLD, color: "white" } : { background: "white" }}>
      <div className="flex items-start justify-between">
        <div>
          <div className={`text-sm font-semibold ${dark ? "text-white/80" : ""}`}>{label}</div>
          <div className={`num mt-2 text-3xl font-bold tracking-[-0.02em] ${tone === "up" ? "text-up" : tone === "down" ? "text-down" : ""}`}>{value}</div>
          {sub && <div className={`mt-1 text-xs ${dark ? "text-white/60" : "text-muted"}`}>{sub}</div>}
        </div>
        {bars && <div className="flex h-12 items-end gap-1">{bars.map((b, i) => <span key={i} className="w-2.5 rounded-sm" style={{ height: `${Math.max(8, (b / max) * 100)}%`, background: i === bars.indexOf(Math.max(...bars)) ? "var(--brass-on-dark)" : "rgba(255,255,255,0.35)" }} />)}</div>}
      </div>
    </SpotlightCard>
  );
}

function HealthGauge({ v }: { v: number | null }) {
  const r = 80, c = Math.PI * r, p = (v ?? 0) / 100;
  return (
    <svg viewBox="0 0 200 120" className="w-[240px]" role="img" aria-label={`Position health ${v ?? "none"}`}>
      <path d="M20 105 A80 80 0 0 1 180 105" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="14" strokeLinecap="round" strokeDasharray="3 5" />
      <path d="M20 105 A80 80 0 0 1 180 105" fill="none" stroke="url(#hg)" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} />
      <defs><linearGradient id="hg" x1="0" x2="1"><stop offset="0" stopColor="var(--predict)" /><stop offset="1" stopColor="var(--brass-on-dark)" /></linearGradient></defs>
      <text x="100" y="92" textAnchor="middle" fill="white" fontSize="40" fontWeight="700">{v == null ? "—" : v}</text>
      <text x="100" y="112" textAnchor="middle" fill="rgba(255,255,255,0.6)" fontSize="11">of 100 health</text>
    </svg>
  );
}

function Bars({ data }: { data: { k: string; name: string; v: number; long?: boolean }[] }) {
  if (!data.length) return <p className="py-14 text-center text-sm text-muted">No open positions yet.</p>;
  const max = Math.max(...data.map((d) => d.v));
  return (
    <div className="mt-4 flex h-56 items-end gap-2">
      {data.map((d, i) => (
        <div key={d.k} className="group flex flex-1 flex-col items-center gap-2" title={`${d.name} ${usd(d.v)}`}>
          <span className="num text-[10px] text-muted opacity-0 transition group-hover:opacity-100">{usd(d.v)}</span>
          <div className="w-full rounded-t-lg" style={{
            height: `${Math.max(4, (d.v / max) * 170)}px`,
            background: i === 0 ? "var(--dark)" : `repeating-linear-gradient(135deg, ${d.long === false ? "var(--predict-tint)" : "var(--line)"} 0 5px, #fff 5px 8px)`,
            boxShadow: "inset 0 0 0 1px var(--line)",
          }} />
          <span className="w-full truncate text-center text-[10px] text-muted">{d.name}</span>
        </div>
      ))}
    </div>
  );
}

function PnlBars({ data }: { data: { k: string; name: string; v: number }[] }) {
  if (!data.length) return <p className="py-14 text-center text-sm text-muted">No open positions yet.</p>;
  const max = Math.max(1e-9, ...data.map((d) => Math.abs(d.v)));
  return (
    <ul className="mt-4 space-y-2">
      {data.map((d) => (
        <li key={d.k} className="grid grid-cols-[120px_1fr_80px] items-center gap-3 text-sm">
          <span className="truncate text-muted">{d.name}</span>
          <span className="relative h-3 rounded-full bg-[var(--surface-sunk)]"><span className={`absolute top-0 h-3 rounded-full ${d.v >= 0 ? "left-1/2 bg-up" : "right-1/2 bg-down"}`} style={{ width: `${(Math.abs(d.v) / max) * 50}%` }} /></span>
          <span className={`num text-right ${tone(d.v)}`}>{signed(d.v)}</span>
        </li>
      ))}
    </ul>
  );
}

function AllocationCard({ alloc, total }: { alloc: { k: string; v: number; c: string }[]; total: number }) {
  let acc = 0;
  const R = 52, C = 2 * Math.PI * R;
  const top = [...alloc].sort((a, b) => b.v - a.v)[0];
  return (
    <section className="rounded-[22px] border border-line bg-surface p-6">
      <div className="text-sm font-semibold">◔ Asset Allocation</div>
      {total <= 0 ? <p className="py-10 text-center text-sm text-muted">No assets yet.</p> : (
        <div className="mt-4 flex flex-wrap items-center gap-8">
          <svg viewBox="0 0 140 140" className="h-40 w-40 -rotate-90" aria-hidden>
            <circle cx="70" cy="70" r={R} fill="none" stroke="var(--surface-sunk)" strokeWidth="18" />
            {alloc.map((a) => { const len = (a.v / total) * C; const el = <circle key={a.k} cx="70" cy="70" r={R} fill="none" stroke={a.c} strokeWidth="18" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} />; acc += len; return el; })}
          </svg>
          <div className="min-w-[220px] flex-1 space-y-2">
            <div className="num text-3xl font-bold">{Math.round((top.v / total) * 100)}% <span className="text-base font-medium text-muted">in {top.k}</span></div>
            {alloc.map((a) => (
              <div key={a.k} className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: a.c }} />{a.k}</span><span className="num">{usd(a.v, 2)} <span className="text-muted">· {((a.v / total) * 100).toFixed(1)}%</span></span></div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Section({ title, icon, tone: c, empty, emptyText, emptyHref, emptyCta, children }: { title: string; icon: React.ReactNode; tone: string; empty: boolean; emptyText: string; emptyHref: string; emptyCta: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="text-sm font-semibold" style={{ color: c }}><span className="inline-flex items-center gap-2">{icon}{title}</span></div>
      {empty ? (
        <div className="rounded-[22px] border border-line bg-surface p-10 text-center">
          <div className="text-2xl text-muted">{icon}</div>
          <p className="mt-1 text-sm text-muted">{emptyText}</p>
          <Link href={emptyHref} className="mt-3 inline-block rounded-full px-5 py-2 text-sm font-semibold text-[var(--dark)]" style={{ background: CTA_GRAD }}>{emptyCta}</Link>
        </div>
      ) : children}
    </section>
  );
}

function SmallBtn({ children, busy, disabled, onClick }: { children: React.ReactNode; busy?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={disabled} className="rounded-full px-4 py-2 text-xs font-semibold text-[var(--dark)] disabled:opacity-50" style={{ background: CTA_GRAD }}>
      {busy ? "Confirm…" : children}
    </button>
  );
}

/** Recent transactions signed by this wallet, straight from the RPC. */
function Transactions({ owner }: { owner: PublicKey }) {
  const q = useQuery({
    queryKey: ["wallet", "tx", owner.toBase58()],
    refetchInterval: 30_000,
    queryFn: () => connection.getSignaturesForAddress(owner, { limit: 25 }),
  });
  const cluster = CLUSTER === "localnet" ? `custom&customUrl=${encodeURIComponent(RPC_URL)}` : CLUSTER;
  return (
    <ListCard minWidth={640} cols={[{ label: "Signature" }, { label: "Time" }, { label: "Status" }, { label: "", align: "right" }]}>
      {q.isLoading && <tr><td colSpan={4} className="px-5 py-10 text-center text-muted">Loading…</td></tr>}
      {q.data?.length === 0 && <tr><td colSpan={4} className="px-5 py-10 text-center text-muted">No transactions yet.</td></tr>}
      {q.data?.map((t) => (
        <tr key={t.signature} className="border-b border-line/70 last:border-0">
          <td className="px-5 py-3 font-mono text-xs">{t.signature.slice(0, 10)}…{t.signature.slice(-6)}</td>
          <td className="px-5 py-3 text-sm text-muted">{t.blockTime ? new Date(t.blockTime * 1000).toLocaleString() : "–"}</td>
          <td className="px-5 py-3 text-sm">{t.err ? <span className="text-down">Failed</span> : <span className="text-up">Confirmed</span>}</td>
          <td className="px-5 py-3 text-right"><a href={`https://explorer.solana.com/tx/${t.signature}?cluster=${cluster}`} target="_blank" rel="noreferrer" className="text-sm font-semibold text-[var(--brass-text)] hover:underline">Explorer <ArrowUpRight size={12} className="inline-block align-[-2px]" aria-hidden /></a></td>
        </tr>
      ))}
    </ListCard>
  );
}
