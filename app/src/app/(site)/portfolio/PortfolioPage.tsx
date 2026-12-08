"use client";
import { ArrowRight, ArrowUpRight, ArrowDown, ArrowUp, CheckCircle, WarningCircle, Wallet, X } from "@phosphor-icons/react";
// /portfolio: everything the connected wallet holds across the four programs, read on-chain.
// Layout (dashboard): header with actions; account value with a 12-month projection beside small stat cards;
// health gauge, allocation and exposure; one holdings table with tabs. A perp row opens a detail drawer.
// Perps positions (live PnL + rent/funding), prediction shares and parlays, LP vault shares, Shield proofs
// and royalties. Gold theme. Values marked ≈ are estimates (see each row).
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { CLUSTER, connection, fx, humanError, num, pda, programs, PublicKey, RPC_URL } from "@/chain";
import { pnl } from "@/chain/math";
import { cityName, useChain, useTiles, usd, type Tile } from "@/lib/data";
import { label as marketLabel, pmStatus, question, useNow, usePmMarkets, type PmView } from "@/lib/pm";
import { realizedPnl, useResults, type ResultRow } from "@/lib/results";
import { epochOf, shieldPda } from "@/lib/shield";
import { cuIx, SYS, TOKEN, useRefresh, useSigner, useUsdcBalance } from "@/lib/wallet";
import { AssetCell } from "@/components/kit";
import RollNumber from "@/components/home/yield/RollNumber";
import { poll } from "@/lib/poll";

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
    refetchInterval: poll(20_000),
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

type Tab = "perps" | "preds" | "lps" | "results" | "shield" | "tx";
const EASE = [0.32, 0.72, 0, 1] as const;

export default function PortfolioPage() {
  const s = useSigner();
  const tiles = useTiles();
  const chain = useChain();
  const pm = usePmMarkets();
  const bal = useUsdcBalance();
  const refresh = useRefresh();
  const h = useHoldings(s?.owner);
  const results = useResults(s?.owner);
  const realized = realizedPnl(results.data);
  const [tab, setTab] = useState<Tab>("perps");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const now = useNow();
  useEffect(() => { if (!msg) return; const id = setTimeout(() => setMsg(null), 5000); return () => clearTimeout(id); }, [msg]);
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
    { k: "Wallet USDC", v: cash, c: "var(--line-strong)" },
    { k: "Perps", v: Math.max(0, perpsEq), c: "var(--brass)" },
    { k: "Predictions", v: predEq, c: "var(--predict)" },
    { k: "LP vaults", v: lpEq, c: "var(--text)" },
  ];
  const allocTotal = alloc.reduce((x, a) => x + a.v, 0);

  const perHealth = (p: (typeof perps)[number]) => Math.round(Math.max(0, Math.min(100, ((p.equity / Math.max(1e-9, 0.1 * p.size)) - 1) / 9 * 100)));
  const healthText = (v: number | null) => v == null ? "No open perps." : v >= 60 ? "Comfortably above maintenance margin." : v >= 30 ? "Watch your margin." : "Close to liquidation. Add margin or reduce size.";
  const changePct = deposits > 0 ? (earnings / deposits) * 100 : null;
  const L = perps.filter((p) => p.isLong).reduce((x, p) => x + p.size, 0), S = perps.filter((p) => !p.isLong).reduce((x, p) => x + p.size, 0);
  const sel = perps.find((p) => p.key === openKey);
  const counts: Record<Tab, number> = { perps: perps.length, preds: preds.length + openParlays.length, lps: lps.length, results: results.data?.length ?? 0, shield: proofs.length + royalties.length, tx: 0 };

  return (
    <div className="pf">
      {/* header: name first, actions on the right */}
      <header className="pf-head">
        <div>
          <h1 className="pf-h1">Your Portfolio</h1>
          <p className="pf-sub">{s ? `${s.owner.toBase58().slice(0, 4)}…${s.owner.toBase58().slice(-4)} · perps, predictions, vaults and Shield in one place.` : "Connect your wallet to view your portfolio."}</p>
        </div>
        <div className="pf-actions">
          <Link href="/earn" className="pf-btn">Supply to vaults</Link>
          <Link href="/markets" className="pf-btn pf-btn-dark">View all markets <ArrowRight size={16} weight="bold" aria-hidden /></Link>
        </div>
      </header>

      {/* account value + small stat cards */}
      <section className="pf-top">
        <div className="pf-card pf-hero">
          <div className="pf-label"><Wallet size={16} aria-hidden /> Account value</div>
          <ValueChart value={equity} perYear={yieldYr} change={changePct} />
        </div>
        <div className="pf-side">
          <Stat label="Wallet USDC" value={usd(cash, 2)} sub={`Collateral in open positions ${usd(deposits, 2)}`} />
          <Stat label="Unrealised PnL" value={signed(upnl)} tone={upnl} sub={`${perps.length} open perp${perps.length === 1 ? "" : "s"}`} />
          <Stat label="Realized PnL" value={signed(realized)} tone={realized} sub="settled markets and parlays" />
          <Stat label="Rent & funding" value={signed(funding, 4)} tone={funding} sub="received (+) or paid (−)" />
          <Stat label="Claimable royalties" value={usd(claimable, 2)} sub="Shield data, closed epochs" />
        </div>
      </section>

      {/* health, allocation, exposure */}
      <section className="pf-row3">
        <div className="pf-card pf-pad">
          <div className="pf-title">Position health</div>
          <Gauge v={health} />
          <p className="pf-note">{healthText(health)}</p>
        </div>
        <AllocationCard alloc={alloc} total={allocTotal} />
        <div className="pf-card pf-pad">
          <div className="pf-title-row"><span className="pf-title">Exposure by market</span><span className="num pf-muted">{usd(L + S)} notional</span></div>
          <div className="pf-ls">{L + S > 0 && <><span className="bg-up" style={{ flex: L }} /><span className="bg-down" style={{ flex: S }} /></>}</div>
          <div className="pf-ls-key num"><span className="text-up">Long {usd(L)}</span><span className="text-down">Short {usd(S)}</span></div>
          <Exposure data={exposure} />
        </div>
      </section>

      {/* results: settled prediction markets and parlays, with what they paid or cost */}
      {s && (
        <section className="pf-card">
          <div className="pf-table-head">
            <span className="pf-title">Results</span>
            {results.isFetching && <span className="pf-muted text-[13px]">Refreshing…</span>}
          </div>
          <div className="pf-scroll">
            {results.isError ? <p className="pf-empty text-down">Could not read results: {humanError(results.error)}</p>
              : <ResultsTable rows={(results.data ?? []).slice(0, 5)} pmByKey={pmByKey} tileByFeed={tileByFeed} />}
          </div>
        </section>
      )}

      {/* holdings */}
      <section className="pf-card">
        <div className="pf-table-head">
          <span className="pf-title">Holdings</span>
          {h.isFetching && s && <span className="pf-muted text-[13px]">Refreshing…</span>}
        </div>
        <div className="pf-tabs" role="tablist" aria-label="Holdings">
          {([["perps", "Perp positions"], ["preds", "Predictions"], ["lps", "LP vaults"], ["results", "Results"], ["shield", "Shield"], ["tx", "Transactions"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={tab === k ? "is-on" : ""}>
              {l}{k !== "tx" && s ? <span className="num">{counts[k]}</span> : null}
            </button>
          ))}
        </div>

        {!s ? (
          <div className="pf-empty">
            <p>Nothing is stored by us. Everything here is read from the chain.</p>
            <div className="mt-4 flex justify-center"><ConnectWallet /></div>
          </div>
        ) : h.isLoading ? <p className="pf-empty">Reading your positions from the chain…</p>
          : h.isError ? <p className="pf-empty text-down">Could not read the chain: {humanError(h.error)}</p> : (
          <div className="pf-scroll">
            {tab === "perps" && (perps.length === 0 ? <Empty text="No open perps." href="/markets" cta="Browse markets" /> : (
              <table className="pf-table">
                <thead><tr><th>Market</th><th>Side</th><th className="r">Size</th><th className="r">Entry → Mark</th><th className="r">PnL</th><th className="r">Rent / funding</th><th className="r">Margin</th></tr></thead>
                <tbody>
                  {perps.map((p) => (
                    <tr key={p.key} className="is-click" tabIndex={0} onClick={() => setOpenKey(p.key)} onKeyDown={(e) => e.key === "Enter" && setOpenKey(p.key)}>
                      <td><AssetCell t={p.t} title={nameOf(p.t, p.m?.tile)} sub={p.t?.id ?? p.m?.tile} size={30} /></td>
                      <td><span className={`pf-pill ${p.isLong ? "is-up" : "is-down"}`}>{p.isLong ? "Long" : "Short"} {p.lev.toFixed(1)}×</span></td>
                      <td className="r num">{usd(p.size, 2)}</td>
                      <td className="r num pf-muted">{usd(p.entry)} → <span className="text-text">{p.m ? usd(p.m.mark) : "–"}</span></td>
                      <td className={`r num ${tone(p.upnl)}`}>{signed(p.upnl)}</td>
                      <td className={`r num ${tone(p.funding)}`}>{signed(p.funding, 4)}</td>
                      <td className="r num">{usd(p.equity, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}

            {tab === "preds" && (preds.length + openParlays.length === 0 ? <Empty text="No prediction shares." href="/predict" cta="Make a prediction" /> : (
              <table className="pf-table">
                <thead><tr><th>Market</th><th className="r">YES</th><th className="r">NO</th><th className="r">Price</th><th className="r">Value ≈</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {preds.map((x) => (
                    <tr key={x.market}>
                      <td><AssetCell t={x.t} size={30} title={<span className="text-sm">{x.m && x.t ? question(x.m, cityName(x.t)) : nameOf(x.t, x.m?.tileId)}</span>} /></td>
                      <td className="r num">{x.yes.toFixed(2)}</td>
                      <td className="r num">{x.no.toFixed(2)}</td>
                      <td className="r num pf-muted">{x.m ? `${(x.m.pYes * 100).toFixed(1)}¢` : "–"}</td>
                      <td className="r num">{usd(x.value, 2)}</td>
                      <td>{!x.m ? "–" : <span className="pf-pill">{x.m.voided ? "Voided · $0.50" : x.m.resolved ? (x.m.outcomeYes ? "Resolved YES" : "Resolved NO") : pmStatus(x.m, now) === "LIVE" ? "Open" : "Closed"}</span>}</td>
                      <td className="r">{x.m?.resolved || x.m?.voided
                        ? <SmallBtn busy={busy === x.market} disabled={!!busy} onClick={() => redeem(x)}>Redeem</SmallBtn>
                        : <Link href="/predict" className="pf-link">Trade <ArrowRight size={14} aria-hidden /></Link>}</td>
                    </tr>
                  ))}
                  {openParlays.map((p) => (
                    <tr key={p.key}>
                      <td colSpan={4} className="text-sm font-medium">{p.n}-leg parlay <span className="pf-muted font-normal">· {p.legs.map((l, i) => { const m = pmByKey.get(l); const t = m ? tileByFeed.get(m.feed) : undefined; return `${p.picks[i] ? "YES" : "NO"} ${nameOf(t, m?.tileId)}`; }).join(" · ")}</span></td>
                      <td className="r num">{usd(p.stake, 2)} → {usd(p.payout, 2)}</td>
                      <td><span className="pf-pill">Open</span></td>
                      <td className="r"><Link href="/predict" className="pf-link">Settle <ArrowRight size={14} aria-hidden /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}

            {tab === "lps" && (lps.length === 0 ? <Empty text="No vault deposits." href="/earn" cta="Become the house" /> : (
              <table className="pf-table">
                <thead><tr><th>Vault</th><th className="r">Your value ≈</th><th className="r">Vault OI</th><th className="r">Unlocks</th><th /></tr></thead>
                <tbody>
                  {lps.map((x) => (
                    <tr key={x.market}>
                      <td><AssetCell t={x.t} title={nameOf(x.t)} sub={x.t?.id} size={30} /></td>
                      <td className="r num">{usd(x.value, 2)}</td>
                      <td className="r num pf-muted">{x.m ? usd(x.m.oiLong + x.m.oiShort) : "–"}</td>
                      <td className="r">{x.unlockAt <= now ? <span className="pf-pill is-up">Unlocked</span> : new Date(x.unlockAt * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</td>
                      <td className="r"><Link href="/earn" className="pf-link">Manage <ArrowRight size={14} aria-hidden /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}

            {tab === "shield" && (proofs.length + royalties.length === 0 ? <Empty text="No Shield proofs on this wallet." href="/shield" cta="Protect a home" /> : (
              <>
                {proofs.length > 0 && (
                  <table className="pf-table">
                    <thead><tr><th>Home market</th><th className="r">Attested range</th><th className="r">Hedged</th><th className="r">Data points</th></tr></thead>
                    <tbody>
                      {proofs.map((x) => (
                        <tr key={x.feed}>
                          <td><AssetCell t={x.t} title={nameOf(x.t)} sub={new Date(x.created * 1000).toLocaleDateString()} size={30} /></td>
                          <td className="r num">{usd(x.lo)} – {usd(x.hi)}</td>
                          <td className="r num">{x.notional ? usd(x.notional) : <Link href="/shield" className="pf-link">Open hedge <ArrowRight size={14} aria-hidden /></Link>}</td>
                          <td className="r num">{x.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {royalties.length > 0 && (
                  <table className="pf-table">
                    <thead><tr><th>Data royalties</th><th className="r">Epoch</th><th className="r">Submissions</th><th className="r">Share ≈</th><th /></tr></thead>
                    <tbody>
                      {[...royalties].sort((a, b) => b.epoch - a.epoch).map((r) => (
                        <tr key={`${r.feed}-${r.epoch}`}>
                          <td><AssetCell t={r.t} title={nameOf(r.t)} size={30} /></td>
                          <td className="r num">{r.epoch}{r.epoch === epochNow && <span className="pf-muted"> (open)</span>}</td>
                          <td className="r num">{r.count}</td>
                          <td className="r num">{usd(r.share, 2)}</td>
                          <td className="r">{r.claimed ? <span className="pf-muted">Claimed</span>
                            : r.epoch >= epochNow ? <span className="pf-muted">Next epoch</span>
                            : <SmallBtn busy={busy === `${r.feed}-${r.epoch}`} disabled={!!busy || r.share <= 0} onClick={() => claim(r)}>Claim</SmallBtn>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            ))}

            {tab === "results" && <ResultsTable rows={results.data ?? []} pmByKey={pmByKey} tileByFeed={tileByFeed} />}
            {tab === "tx" && <Transactions owner={s.owner} />}
          </div>
        )}
      </section>

      {/* drawer: one perp position in detail */}
      <AnimatePresence>
        {sel && (
          <>
            <motion.div className="pf-scrim" onClick={() => setOpenKey(null)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
            <motion.aside role="dialog" aria-label={`${nameOf(sel.t, sel.m?.tile)} position`} className="pf-drawer"
              initial={{ x: "104%" }} animate={{ x: 0 }} exit={{ x: "104%" }} transition={{ duration: 0.45, ease: EASE }}>
              <Drawer p={sel} name={nameOf(sel.t, sel.m?.tile)} health={perHealth(sel)} healthText={healthText(perHealth(sel))} busy={busy === sel.key}
                onClose={() => setOpenKey(null)} onClosePos={() => closePos(sel)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* toast */}
      <AnimatePresence>
        {msg && (
          <motion.div role="status" className={`pf-toast ${msg.ok ? "" : "is-err"}`} initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.3, ease: EASE }}>
            {msg.ok ? <CheckCircle size={18} weight="fill" aria-hidden /> : <WarningCircle size={18} weight="fill" aria-hidden />}
            <span>{msg.text}</span>
            <button onClick={() => setMsg(null)} aria-label="Dismiss"><X size={14} /></button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Stat({ label, value, sub, tone: t }: { label: string; value: string; sub?: string; tone?: number }) {
  return (
    <div className="pf-card pf-stat">
      <div className="pf-label">{label}</div>
      <div className={`pf-stat-v num ${t == null ? "" : tone(t)}`}>{value}</div>
      {sub && <div className="pf-stat-s">{sub}</div>}
    </div>
  );
}

/** Account value now, and where it goes in 12 months at the current funding rate. Hover to read a month. */
function ValueChart({ value, perYear, change }: { value: number; perYear: number; change: number | null }) {
  const reduce = !!useReducedMotion();
  const [hi, setHi] = useState<number | null>(null);
  const W = 640, H = 220, P = 6, N = 12;
  const pts = Array.from({ length: N + 1 }, (_, m) => value + (perYear * m) / 12);
  const lo = Math.min(...pts), hiV = Math.max(...pts), span = hiV - lo || Math.max(1, Math.abs(value) * 0.02 || 1);
  const X = (i: number) => P + (i / N) * (W - P * 2);
  const Y = (v: number) => H - P - ((v - lo) / span) * (H - P * 2) * 0.8 - (hiV === lo ? (H - P * 2) * 0.4 : 0);
  const line = pts.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const i = hi ?? 0;
  const date = (m: number) => { const d = new Date(); d.setMonth(d.getMonth() + m); return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); };
  const up = (change ?? 0) >= 0;
  return (
    <>
      <div className="pf-hero-row">
        <p className="pf-big"><RollNumber value={usd(pts[i], 2)} /><span className="pf-big-u">USD</span></p>
        {change != null && hi == null && (
          <span className={`pf-chg ${up ? "text-up" : "text-down"}`}>{Math.abs(change).toFixed(1)}% {up ? <ArrowUp size={14} weight="bold" aria-hidden /> : <ArrowDown size={14} weight="bold" aria-hidden />}</span>
        )}
        {hi != null && <span className="pf-muted text-[13px]">{date(i)}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="pf-chart" role="img" aria-label={`Account value ${usd(value, 2)}; projection at the current funding rate: ${usd(pts[N], 2)} in 12 months.`}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHi(Math.max(0, Math.min(N, Math.round(((e.clientX - r.left) / r.width) * N)))); }}
        onPointerLeave={() => setHi(null)}>
        <defs>
          <linearGradient id="pf-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--up)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--up)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} className="pf-grid" />)}
        <motion.path d={`${line} L${X(N)},${H} L${X(0)},${H} Z`} fill="url(#pf-area)" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.6 }} />
        <motion.path d={line} className="pf-line" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: EASE }} />
        {hi != null && <line x1={X(i)} x2={X(i)} y1={0} y2={H} className="pf-cross" />}
        <motion.circle r={5} className="pf-dot" initial={false} animate={{ cx: X(i), cy: Y(pts[i]) }} transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 400, damping: 34 }} />
      </svg>
      <div className="pf-axis"><span>{date(0)}</span><span>projection at the current funding rate</span><span>{date(N)}</span></div>
    </>
  );
}

/** Half-circle gauge with a needle, like a live reading: warn at 30, comfortable from 60. */
function Gauge({ v, size = 240 }: { v: number | null; size?: number }) {
  const reduce = !!useReducedMotion();
  const [ready, setReady] = useState(reduce);
  useEffect(() => { const id = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(id); }, []);
  const p = ready ? (v ?? 0) / 100 : 0, r = 80, c = Math.PI * r;
  const col = v == null ? "var(--line-strong)" : v < 30 ? "var(--down)" : v < 60 ? "var(--brass)" : "var(--up)";
  const tick = (f: number) => { const a = Math.PI * (1 - f); return { x: 100 + Math.cos(a) * 96, y: 100 - Math.sin(a) * 96 }; };
  const ease = "1.2s cubic-bezier(.32,.72,0,1)";
  return (
    <div className="pf-gauge-wrap">
      <svg viewBox="0 0 200 112" style={{ width: size }} className="pf-gauge" role="img" aria-label={`Position health ${v ?? "none"} of 100`}>
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--surface-sunk)" strokeWidth="12" strokeLinecap="round" />
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke={col} strokeWidth="12" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} style={{ transition: `stroke-dasharray ${ease}` }} />
        {[0.3, 0.6].map((f) => { const a = tick(f), b = { x: 100 + (a.x - 100) * 0.86, y: 100 + (a.y - 100) * 0.86 }; return <line key={f} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--text-3)" strokeWidth="1.5" />; })}
        <g style={{ transform: `rotate(${-90 + 180 * p}deg)`, transformOrigin: "100px 100px", transformBox: "view-box", transition: `transform ${ease}` }}>
          <line x1={100} y1={100} x2={100} y2={40} stroke="var(--text)" strokeWidth="3" strokeLinecap="round" />
        </g>
        <circle cx={100} cy={100} r={6} fill="var(--text)" />
      </svg>
      <div className="pf-gauge-n"><span className="num">{v == null ? "—" : v}</span> of 100 health</div>
    </div>
  );
}

function Exposure({ data }: { data: { k: string; name: string; v: number; long?: boolean }[] }) {
  if (!data.length) return <p className="pf-muted py-6 text-center text-sm">No open positions yet.</p>;
  const max = Math.max(...data.map((d) => d.v));
  return (
    <ul className="pf-exp">
      {data.slice(0, 6).map((d) => (
        <li key={d.k}>
          <span className="truncate">{d.name}</span>
          <span className="pf-exp-bar"><span className={d.long === false ? "bg-down" : "bg-up"} style={{ width: `${(d.v / max) * 100}%` }} /></span>
          <span className="num">{usd(d.v)}</span>
        </li>
      ))}
    </ul>
  );
}

function AllocationCard({ alloc, total }: { alloc: { k: string; v: number; c: string }[]; total: number }) {
  const [on, setOn] = useState<string | null>(null);
  const R = 52, C = 2 * Math.PI * R;
  const segs = alloc.map((a, i) => ({ ...a, len: (a.v / Math.max(1e-9, total)) * C, off: alloc.slice(0, i).reduce((x, b) => x + (b.v / Math.max(1e-9, total)) * C, 0) }));
  const top = [...alloc].sort((a, b) => b.v - a.v)[0];
  const focus = alloc.find((a) => a.k === on) ?? top;
  return (
    <div className="pf-card pf-pad">
      <div className="pf-title">Asset Allocation</div>
      {total <= 0 ? <p className="pf-muted py-10 text-center text-sm">No assets yet.</p> : (
        <div className="pf-alloc">
          <div className="pf-donut">
            <svg viewBox="0 0 140 140" className="-rotate-90" aria-hidden>
              <circle cx="70" cy="70" r={R} fill="none" stroke="var(--surface-sunk)" strokeWidth="16" />
              {segs.map((a) => <circle key={a.k} cx="70" cy="70" r={R} fill="none" stroke={a.c} strokeWidth={on === a.k ? 20 : 16} strokeDasharray={`${a.len} ${C - a.len}`} strokeDashoffset={-a.off} style={{ transition: "stroke-width .25s, opacity .25s", opacity: on && on !== a.k ? 0.35 : 1 }} />)}
            </svg>
            <span className="pf-donut-c"><b className="num">{Math.round((focus.v / total) * 100)}%</b><span>{focus.k}</span></span>
          </div>
          <ul className="pf-legend">
            {alloc.map((a) => (
              <li key={a.k} onPointerEnter={() => setOn(a.k)} onPointerLeave={() => setOn(null)}>
                <span><i style={{ background: a.c }} />{a.k}</span><span className="num">{usd(a.v, 2)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

type PerpRow = { key: string; isLong: boolean; size: number; entry: number; collateral: number; funding: number; upnl: number; equity: number; lev: number; opened: number; t?: Tile; m?: { tile: string; mark: number; paused: boolean } };
function Drawer({ p, name, health, healthText, busy, onClose, onClosePos }: { p: PerpRow; name: string; health: number; healthText: string; busy: boolean; onClose: () => void; onClosePos: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  const cells: [string, string, number?][] = [
    ["Size", usd(p.size, 2)], ["Entry → Mark", `${usd(p.entry)} → ${p.m ? usd(p.m.mark) : "–"}`],
    ["PnL", signed(p.upnl), p.upnl], ["Rent / funding", signed(p.funding, 4), p.funding],
    ["Margin", usd(p.equity, 2)], ["Collateral", usd(p.collateral, 2)],
  ];
  return (
    <div className="pf-dr">
      <div className="pf-dr-head">
        <AssetCell t={p.t} title={name} sub={<span className={`pf-pill ${p.isLong ? "is-up" : "is-down"}`}>{p.isLong ? "Long" : "Short"} {p.lev.toFixed(1)}×</span>} size={40} />
        <button onClick={onClose} className="pf-x" aria-label="Close"><X size={18} /></button>
      </div>
      <div className="pf-dr-sec">
        <div className="pf-title">Position health</div>
        <div className="flex justify-center"><Gauge v={health} size={260} /></div>
        <p className="pf-note">{healthText}</p>
      </div>
      <div className="pf-dr-grid">
        {cells.map(([k, v, t]) => (
          <div key={k} className="pf-mini"><div className="pf-label">{k}</div><div className={`num pf-mini-v ${t == null ? "" : tone(t)}`}>{v}</div></div>
        ))}
      </div>
      <div className="pf-dr-foot">
        {p.m && <Link href={`/markets?m=${encodeURIComponent(p.m.tile)}`} className="pf-btn">Manage positions <ArrowUpRight size={14} aria-hidden /></Link>}
        <button className="pf-btn pf-btn-dark" disabled={busy || !p.m || p.m.paused} onClick={onClosePos}>{busy ? "Confirm…" : p.m?.paused ? "Paused" : "Close"}</button>
      </div>
    </div>
  );
}

function Empty({ text, href, cta }: { text: string; href: string; cta: string }) {
  return (
    <div className="pf-empty">
      <p>{text}</p>
      <Link href={href} className="pf-btn mt-4">{cta} <ArrowRight size={14} aria-hidden /></Link>
    </div>
  );
}

function SmallBtn({ children, busy, disabled, onClick }: { children: React.ReactNode; busy?: boolean; disabled?: boolean; onClick: () => void }) {
  return <button onClick={onClick} disabled={disabled} className="pf-btn pf-btn-sm pf-btn-dark">{busy ? "Confirm…" : children}</button>;
}

/** Settled markets and parlays: cost, payout, P&L (green or rose) and the outcome. Paying-out rows show the amount owed. */
function ResultsTable({ rows, pmByKey, tileByFeed }: { rows: ResultRow[]; pmByKey: Map<string, PmView>; tileByFeed: Map<string, Tile> }) {
  if (rows.length === 0) return <Empty text="No settled markets or parlays yet." href="/predict" cta="Make a prediction" />;
  return (
    <table className="pf-table">
      <thead><tr><th>Market</th><th>Side</th><th className="r">Cost</th><th className="r">Payout</th><th className="r">P&amp;L</th><th>Result</th></tr></thead>
      <tbody>
        {rows.map((r) => {
          const m = r.market ? pmByKey.get(r.market) : undefined;
          const t = m ? tileByFeed.get(m.feed) : undefined;
          const name = r.kind === "parlay" ? "Parlay"
            : m ? `${marketLabel(t, m.tileId)} ${m.strikeBps === 0 ? "up at all" : `≥ +${(m.strikeBps / 100).toFixed(1)}%`} · ${new Date(m.expiryTs * 1000).toLocaleDateString("en-US", { month: "short" })} print`
            : `${(r.market ?? "").slice(0, 8)}…`;
          return (
            <tr key={r.key}>
              <td className="text-sm">{name}</td>
              <td className="pf-muted">{r.side}</td>
              <td className="r num pf-muted">{usd(r.cost, 2)}</td>
              <td className="r num">{usd(r.payout, 2)}</td>
              <td className={`r num font-semibold ${tone(r.pnl)}`}>{signed(r.pnl)}</td>
              <td>
                {r.status === "void" ? <span className="pf-pill">Void</span>
                  : r.status === "won" ? <span className="pf-pill is-up">{r.paying ? "Won · paying out…" : "Won"}</span>
                  : <span className="pf-pill is-down">Lost</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Recent transactions signed by this wallet, straight from the RPC. */
function Transactions({ owner }: { owner: PublicKey }) {
  const q = useQuery({
    queryKey: ["wallet", "tx", owner.toBase58()],
    refetchInterval: poll(30_000),
    queryFn: () => connection.getSignaturesForAddress(owner, { limit: 25 }),
  });
  const cluster = CLUSTER === "localnet" ? `custom&customUrl=${encodeURIComponent(RPC_URL)}` : CLUSTER;
  return (
    <table className="pf-table">
      <thead><tr><th>Signature</th><th>Time</th><th>Status</th><th /></tr></thead>
      <tbody>
        {q.isLoading && <tr><td colSpan={4} className="pf-muted text-center">Loading…</td></tr>}
        {q.data?.length === 0 && <tr><td colSpan={4} className="pf-muted text-center">No transactions yet.</td></tr>}
        {q.data?.map((t) => (
          <tr key={t.signature}>
            <td className="num text-[13px]">{t.signature.slice(0, 10)}…{t.signature.slice(-6)}</td>
            <td className="pf-muted">{t.blockTime ? new Date(t.blockTime * 1000).toLocaleString() : "–"}</td>
            <td>{t.err ? <span className="pf-pill is-down">Failed</span> : <span className="pf-pill is-up">Confirmed</span>}</td>
            <td className="r"><a href={`https://explorer.solana.com/tx/${t.signature}?cluster=${cluster}`} target="_blank" rel="noreferrer" className="pf-link">Explorer <ArrowUpRight size={12} aria-hidden /></a></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
