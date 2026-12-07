"use client";
// /earn: LP vaults. Every perp market has one vault that is the counterparty to its traders.
// LPs earn trading fees, funding and the skew premium, and lose when traders win.
// Gold theme (homepage palette). Numbers are read on-chain; nothing here is estimated except where marked ≈.
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { BN, connection, fx, humanError, num, pda, programs, PublicKey } from "@/chain";
import { cityName, fmtLevel, pct, useChain, useTiles, usd, type LiveMarket, type Tile } from "@/lib/data";
import { useNow } from "@/lib/pm";
import GoldShine from "@/components/GoldShine";
import { PageHead, ActionCard, AmountBox, AssetCell, BigStats, Chips, CTA_GRAD, Cta, InfoRows, ListCard, Notice, PctChips, RowArrow, SplitLayout, Tabs, rowCls } from "@/components/kit";
import { SYS, TOKEN, useRefresh, useSigner, useUsdcBalance } from "@/lib/wallet";

const WalletMultiButton = dynamic(() => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton), { ssr: false });
const LP_COOLDOWN = 7 * 86400;       // blocks_perps LP_COOLDOWN_SECS
const LP_RESERVE = 0.2;              // LP_RESERVE_BPS: 20% of the larger side's OI stays in the vault
const LP_OI_MULT = 2;                // open interest can't exceed 2× the vault's NAV
const isOther = (t: Tile) => t.kind === "macro" || t.id === "US-DINING";
const nameOf = (t: Tile) => (isOther(t) ? t.name.replace(/ \(CPI\)$/, "") : `${cityName(t).replace(/,.*$/, "")} ${t.kind === "rent" ? "Rent" : "House"}`);

interface VaultRow {
  t: Tile; m: LiveMarket; balance: number; collateral: number; nav: number; lpShares: number;
  oi: number; util: number; reserve: number; withdrawable: number; myShares: number; myValue: number; unlockAt: number | null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Vault token balances (chunks of 100: the RPC limit), market LP totals and this wallet's LP positions. */
function useVaults(owner?: PublicKey) {
  const chain = useChain();
  const markets = Object.values(chain.data?.live ?? {});
  return useQuery({
    queryKey: ["vaults", markets.length, owner?.toBase58()],
    enabled: markets.length > 0,
    refetchInterval: 20_000,
    queryFn: async () => {
      const keys = markets.map((m) => new PublicKey(m.vault));
      const balances = new Map<string, number>();
      for (let i = 0; i < keys.length; i += 100) {
        const infos = await connection.getMultipleAccountsInfo(keys.slice(i, i + 100));
        infos.forEach((info, j) => {
          // SPL token account: amount is a u64 at byte 64
          if (info) balances.set(keys[i + j].toBase58(), Number(info.data.readBigUInt64LE(64)) / 1e6);
        });
      }
      const p = programs().perps;
      const accts = (await p.account.market.all()) as any[];
      const totals = new Map<string, { lpShares: number; collateral: number }>();
      for (const { publicKey, account: a } of accts) totals.set(publicKey.toBase58(), { lpShares: Number(a.lpShares.toString()), collateral: fx(a.totalCollateral) });
      const mine = new Map<string, { shares: number; last: number }>();
      if (owner) {
        const lps = (await p.account.lpPosition.all([{ memcmp: { offset: 8, bytes: owner.toBase58() } }])) as any[];
        for (const { account: a } of lps) mine.set(a.market.toBase58(), { shares: Number(a.shares.toString()), last: num(a.lastDepositTs) });
      }
      return { balances, totals, mine };
    },
  });
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export default function EarnPage() {
  const tiles = useTiles();
  const chain = useChain();
  const s = useSigner();
  const bal = useUsdcBalance();
  const refresh = useRefresh();
  const v = useVaults(s?.owner);
  const [group, setGroup] = useState<"housing" | "other">("housing");
  const [q, setQ] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [amt, setAmt] = useState(100);
  const [wPct, setWPct] = useState(100);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const now = useNow();

  const rows = useMemo<VaultRow[]>(() => {
    const live = chain.data?.live ?? {};
    const out: VaultRow[] = [];
    for (const t of tiles.data?.tiles ?? []) {
      const m = live[t.id];
      if (!m) continue;
      const balance = v.data?.balances.get(m.vault) ?? 0;
      const tot = v.data?.totals.get(m.market);
      const collateral = tot?.collateral ?? 0;
      // ≈ NAV: vault USDC minus trader collateral. The program also nets open PnL and funding owed (lp_nav).
      const nav = Math.max(0, balance - collateral);
      const oi = m.oiLong + m.oiShort;
      const reserve = Math.max(m.oiLong, m.oiShort) * LP_RESERVE;
      const my = v.data?.mine.get(m.market);
      const lpShares = tot?.lpShares ?? 0;
      const myValue = my && lpShares > 0 ? (my.shares / lpShares) * nav : 0;
      out.push({
        t, m, balance, collateral, nav, lpShares, oi, util: nav > 0 ? oi / (nav * LP_OI_MULT) : 0, reserve,
        withdrawable: Math.max(0, nav - reserve), myShares: my?.shares ?? 0, myValue, unlockAt: my ? my.last + LP_COOLDOWN : null,
      });
    }
    return out;
  }, [tiles.data, chain.data, v.data]);

  const shown = rows
    .filter((r) => (group === "other") === isOther(r.t))
    .filter((r) => !onlyMine || r.myShares > 0)
    .filter((r) => !q || nameOf(r.t).toLowerCase().includes(q.toLowerCase()) || r.t.id.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.myValue - a.myValue || b.nav - a.nav);
  const selRow = rows.find((r) => r.m.market === sel) ?? shown[0] ?? null;
  const totalNav = rows.reduce((x, r) => x + r.nav, 0);
  const totalOi = rows.reduce((x, r) => x + r.oi, 0);
  const myTotal = rows.reduce((x, r) => x + r.myValue, 0);

  const deposit = async () => {
    if (!s?.usdcAta || !selRow) return;
    setBusy(true); setMsg(null);
    try {
      const market = new PublicKey(selRow.m.market);
      await s.p.perps.methods.depositLp(new BN(Math.round(amt * 1e6))).accountsPartial({
        owner: s.owner, market, feed: new PublicKey(selRow.m.feed), vault: new PublicKey(selRow.m.vault), lp: pda.lp(market, s.owner),
        userUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).rpc();
      setMsg({ ok: true, text: `Deposited ${usd(amt)} into ${nameOf(selRow.t)}. Withdrawals unlock in 7 days.` });
      refresh(); v.refetch();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(false); }
  };
  const withdraw = async () => {
    if (!s?.usdcAta || !selRow || selRow.myShares <= 0) return;
    setBusy(true); setMsg(null);
    try {
      const market = new PublicKey(selRow.m.market);
      const shares = wPct === 100 ? BigInt(Math.floor(selRow.myShares)) : BigInt(Math.floor((selRow.myShares * wPct) / 100));
      await s.p.perps.methods.withdrawLp(new BN(shares.toString())).accountsPartial({
        owner: s.owner, market, feed: new PublicKey(selRow.m.feed), vault: new PublicKey(selRow.m.vault), lp: pda.lp(market, s.owner),
        userUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).rpc();
      setMsg({ ok: true, text: `Withdrew ${wPct}% of your ${nameOf(selRow.t)} LP position.` });
      refresh(); v.refetch();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(false); }
  };

  if (tiles.isLoading || chain.isLoading) return <p className="text-muted">Loading vaults…</p>;
  if (chain.isError) return <p className="text-muted">Could not read the vaults from the chain. Refresh to try again.</p>;
  const locked = selRow?.unlockAt != null && selRow.unlockAt > now;

  return (
    <div className="space-y-7">
      <PageHead eyebrow="Earn · LP vaults" title={<>Be the <GoldShine>house.</GoldShine></>}
        sub="Each market has one USDC vault that takes the other side of every trade. Vaults earn trading fees, funding and the skew premium, and lose when traders win." />
      <BigStats items={[
        { label: "Total in vaults ≈", value: totalNav, prefix: "$", compact: true, decimals: 2 },
        { label: "Open interest", value: totalOi, prefix: "$", compact: true, decimals: 2 },
        { label: "Vaults", value: rows.length },
        { label: "Your LP ≈", value: s ? myTotal : null, prefix: "$", decimals: 2 },
      ]} />

      <SplitLayout
        list={<div className="space-y-5">{
          <ListCard
            minWidth={820}
            toolbar={<>
              <Chips items={[["housing", "Housing vaults"], ["other", "Real-world vaults"]] as const} value={group} onChange={setGroup} />
              {s && <label className="ml-1 flex items-center gap-1.5 text-sm text-muted"><input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="accent-[#a07a3c]" />My vaults</label>}
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vaults" aria-label="Search vaults" className="ml-auto w-48 rounded-full border border-line bg-white px-4 py-1.5 text-sm" />
            </>}
            cols={[
              { label: "Vault" }, { label: "Size ≈", align: "right" }, { label: "Open interest", align: "right" },
              { label: "Utilisation" }, { label: "Funding to longs", align: "right" }, { label: "Your position ≈", align: "right" }, { label: "" },
            ]}
          >
            {shown.map((r) => {
              const active = selRow?.m.market === r.m.market;
              return (
                <tr key={r.m.market} onClick={() => setSel(r.m.market)} className={rowCls(active)}>
                  <td className="px-5 py-4"><AssetCell t={r.t} title={nameOf(r.t)} sub={<span className="num">{fmtLevel(r.t, r.m.index)}</span>} /></td>
                  <td className="px-5 py-4 text-right num font-semibold">{usd(r.nav)}</td>
                  <td className="px-5 py-4 text-right num">{usd(r.oi)}</td>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2"><div className="h-1.5 w-24 overflow-hidden rounded bg-[#f8f1e7]"><div className="h-full" style={{ width: `${Math.min(100, r.util * 100)}%`, background: CTA_GRAD }} /></div><span className="num text-xs">{(r.util * 100).toFixed(1)}%</span></div>
                  </td>
                  <td className={`px-5 py-4 text-right num font-semibold ${r.m.longApr >= 0 ? "text-up" : "text-down"}`}>{pct(r.m.longApr * 100)}</td>
                  <td className="px-5 py-4 text-right num font-semibold" style={{ color: r.myValue > 0 ? "#8a6a38" : undefined }}>{r.myValue > 0 ? usd(r.myValue, 2) : "–"}</td>
                  <td className="px-5 py-4 text-right"><RowArrow active={active} onClick={() => setSel(r.m.market)} label={`Select ${nameOf(r.t)}`} /></td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={7} className="px-5 py-10 text-center text-muted">No vaults on this cluster yet.</td></tr>}
          </ListCard>
        }
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-[22px] border border-line bg-white p-5 text-sm">
              <h2 className="font-bold">How vaults earn</h2>
              <p className="mt-2 text-muted">Each market has one USDC vault that takes the other side of every trade. Vaults earn trading fees, funding and the skew premium, and lose when traders win.</p>
            </div>
            <div className="rounded-[22px] border border-line bg-white p-5 text-sm">
              <h2 className="font-bold">Risks, plainly</h2>
              <ul className="mt-2 space-y-1.5 text-muted">
                <li>You are the counterparty. If traders on this market win, the vault loses.</li>
                <li>Deposits lock for 7 days. Withdrawals can&apos;t touch the 20% reserved for open positions.</li>
                <li>No LP trading while the oracle feed is paused.</li>
                <li>Our backtest shows vaults lose money in a long housing boom when most traders are long. APR isn&apos;t shown until there&apos;s real history.</li>
              </ul>
            </div>
          </div>
        </div>}
        side={!selRow ? null : (
          <ActionCard>
            <Tabs tabs={[["deposit", "Deposit"], ["withdraw", "Withdraw"]] as const} value={mode} onChange={setMode} />
            {mode === "deposit" ? (
              <>
                <AmountBox value={amt} onChange={setAmt} t={selRow.t} unit={nameOf(selRow.t)} sub={usd(amt, 2)} />
                <div className="flex items-center justify-between text-sm"><span className="text-muted">Wallet balance</span><span className="num">{bal.data != null ? usd(bal.data, 2) : "—"}</span></div>
                <PctChips disabled={!bal.data} onPick={(f) => setAmt(Math.floor((bal.data ?? 0) * f * 100) / 100)} />
              </>
            ) : (
              <>
                <div className="rounded-2xl bg-[#f8f1e7]/70 px-5 py-4"><div className="num text-3xl font-semibold">{usd((selRow.myValue * wPct) / 100, 2)}</div><div className="mt-1 text-sm text-muted">{wPct}% of your position</div></div>
                <PctChips disabled={selRow.myShares <= 0} onPick={(f) => setWPct(Math.round(f * 100))} />
              </>
            )}
            <InfoRows rows={[
              { label: "Funding to longs", value: pct(selRow.m.longApr * 100), tone: selRow.m.longApr >= 0 ? "up" : "down" },
              { label: "Utilisation", value: `${(selRow.util * 100).toFixed(1)}%` },
            ]} />
            <InfoRows boxed rows={[
              { label: "Vault size ≈", value: usd(selRow.nav), dot: "#af8e5b" },
              { label: "Reserved for OI", value: usd(selRow.reserve), dot: "#e8aab6" },
              { label: "Free to withdraw ≈", value: usd(selRow.withdrawable), dot: "#d9cbb3" },
              { label: "Your position ≈", value: usd(selRow.myValue, 2), dot: "#2b2118" },
              { label: "Unlocks", value: selRow.unlockAt == null ? "–" : locked ? new Date(selRow.unlockAt * 1000).toLocaleDateString() : "Now" },
            ]} />
            {!s ? <div className="[&_button]:!w-full [&_button]:!justify-center [&_button]:!rounded-2xl"><WalletMultiButton /></div> : mode === "deposit" ? (
              <Cta busy={busy} onClick={deposit} disabled={amt < 1 || selRow.m.paused || (bal.data ?? 0) < amt}>
                {selRow.m.paused ? "Feed paused" : (bal.data ?? 0) < amt ? "Insufficient USDC" : amt < 1 ? "Enter an amount" : `Deposit ${usd(amt)}`}
              </Cta>
            ) : (
              <Cta busy={busy} onClick={withdraw} disabled={selRow.myShares <= 0 || locked || selRow.m.paused}>
                {selRow.myShares <= 0 ? "No position" : locked ? "Locked 7 days after deposit" : selRow.m.paused ? "Feed paused" : `Withdraw ${wPct}%`}
              </Cta>
            )}
            <Notice msg={msg} />
          </ActionCard>
        )}
      />
    </div>
  );
}
