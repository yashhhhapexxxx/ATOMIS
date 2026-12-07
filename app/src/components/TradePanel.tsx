"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { BN, fx, humanError, num, pda, PublicKey } from "@/chain";
import { pnl } from "@/chain/math";
import { usd, type LiveMarket } from "@/lib/data";
import { SYS, TOKEN, useRefresh, useSigner, useUsdcBalance } from "@/lib/wallet";

const MAINT = 0.10;
const FEE = 0.0005;

export default function TradePanel({ m, city }: { m: LiveMarket; city: string }) {
  const s = useSigner();
  const bal = useUsdcBalance();
  const refresh = useRefresh();
  const [isLong, setLong] = useState(true);
  const [coll, setColl] = useState(100);
  const [lev, setLev] = useState(3);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const size = coll * lev;
  const balance = bal.data ?? 0;
  const insufficient = !!s && bal.data != null && coll > balance;
  const side = isLong ? m.oiLong : m.oiShort, other = isLong ? m.oiShort : m.oiLong;
  const feeWaived = side + size <= other; // contrarian bonus: still the smaller side after the trade
  const fee = feeWaived ? 0 : size * FEE;
  const liq = isLong ? m.mark * (1 + (MAINT * size - coll) / size) : m.mark * (1 - (MAINT * size - coll) / size);
  const carryYr = (isLong ? m.longApr : -m.longApr) * size;

  const submit = async () => {
    if (!s?.usdcAta) return;
    setBusy(true); setMsg(null);
    try {
      const market = new PublicKey(m.market);
      const sig = await s.p.perps.methods.openPosition(isLong, new BN(Math.round(coll * 1e6)), lev).accountsPartial({
        owner: s.owner, market, feed: new PublicKey(m.feed), vault: new PublicKey(m.vault), position: pda.pos(market, s.owner, isLong),
        ownerUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).rpc();
      setMsg({ ok: true, text: `Opened ${isLong ? "long" : "short"} ${usd(size)} on ${city}. tx ${sig.slice(0, 8)}…` });
      refresh();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(false); }
  };

  return (
    <div className="card p-4 space-y-4">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Side">
        <button role="radio" aria-checked={isLong} onClick={() => setLong(true)} className={`btn ${isLong ? "bg-up text-bg" : "bg-panel-2 text-muted"}`}>▲ Long</button>
        <button role="radio" aria-checked={!isLong} onClick={() => setLong(false)} className={`btn ${!isLong ? "bg-down text-bg" : "bg-panel-2 text-muted"}`}>▼ Short</button>
      </div>
      <label className="block text-sm">
        <div className="flex justify-between text-muted"><span>Collateral (USDC)</span><span className="num">wallet {bal.data != null ? usd(bal.data) : "–"}</span></div>
        <input type="number" min={1} max={Math.max(1, Math.min(10000, balance))} value={coll} onChange={(e) => setColl(Math.max(1, Number(e.target.value)))}
          className="mt-1 w-full bg-bg border border-line rounded-lg px-3 py-2 num" />
        <div className="flex gap-1 mt-1">{[10, 100, 500, 1000].map((v) => <button key={v} onClick={() => setColl(Math.min(v, Math.max(1, balance)))} className="chip hover:text-text">${v}</button>)}<button onClick={() => setColl(Math.max(1, Math.min(10000, balance)))} className="chip hover:text-text">Max</button></div>
      </label>
      <label className="block text-sm">
        <div className="flex justify-between text-muted"><span>Leverage</span><span className="num text-text">{lev}×</span></div>
        <input type="range" min={1} max={m.maxLev} value={lev} onChange={(e) => setLev(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
      </label>
      <dl className="text-sm grid grid-cols-2 gap-y-1.5 num">
        <dt className="text-muted">Position size</dt><dd className="text-right">{usd(size)}</dd>
        <dt className="text-muted">USDC collateral</dt><dd className="text-right">{usd(coll, 2)}</dd>
        <dt className="text-muted">Entry (mark)</dt><dd className="text-right">{usd(m.mark)}</dd>
        <dt className="text-muted">Liquidation ≈</dt><dd className="text-right text-down">{usd(Math.max(0, liq))}</dd>
        <dt className="text-muted">Fee</dt><dd className="text-right">{feeWaived ? <span className="text-up">waived (contrarian)</span> : usd(fee, 2)}</dd>
        <dt className="text-muted">Rent carry / yr</dt><dd className={`text-right ${carryYr >= 0 ? "text-up" : "text-down"}`}>{carryYr >= 0 ? "+" : ""}{usd(carryYr, 2)}</dd>
      </dl>
      {!s ? <WalletMultiButton /> :
        <button className={`btn w-full ${isLong ? "bg-up" : "bg-down"} text-bg`} disabled={busy || m.paused || !s.usdcAta || insufficient || !bal.isSuccess} onClick={submit}>
          {m.paused ? "Feed paused" : busy ? "Confirm in wallet…" : insufficient ? "Insufficient USDC balance" : !bal.isSuccess ? "Loading wallet balance…" : `${isLong ? "Long" : "Short"} ${city} · ${usd(size)}`}
        </button>}
      {msg && <p className={`text-sm ${msg.ok ? "text-up" : "text-down"}`} role="status">{msg.text}</p>}
      <p className="text-[11px] text-muted">Review collateral, leverage, entry, fee, and liquidation estimate before signing. The Solana transaction transfers USDC from your wallet; it does not use a standing token allowance. Partial liquidation starts below 10% maintenance margin.</p>
    </div>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** The connected wallet's long and short positions on this market, with live PnL and rent received. */
export function Positions({ m, city }: { m: LiveMarket; city: string }) {
  const s = useSigner();
  const refresh = useRefresh();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["wallet", "pos", m.market, s?.owner.toBase58()],
    enabled: !!s, refetchInterval: 15_000,
    queryFn: async () => {
      const market = new PublicKey(m.market);
      const mk: any = await s!.p.perps.account.market.fetch(market);
      const out = [];
      for (const isLong of [true, false]) {
        const p: any = await s!.p.perps.account.position.fetchNullable(pda.pos(market, s!.owner, isLong));
        if (!p) continue;
        const size = fx(p.size), entry = fx(p.entry), collateral = fx(p.collateral);
        // cum funding is in RATE (1e9) units per unit notional; longs pay +
        const owed = ((num(mk.cumFunding) - num(p.cumEntry)) / 1e9) * size * (isLong ? 1 : -1);
        out.push({ isLong, size, entry, collateral, upnl: pnl(isLong, size, entry, m.mark), rent: -owed, opened: num(p.openedAt) });
      }
      return out;
    },
  });
  if (!s || !q.data?.length) return null;
  const close = async (isLong: boolean) => {
    setBusy(isLong ? "long" : "short"); setErr(null);
    try {
      const market = new PublicKey(m.market);
      await s.p.perps.methods.closePosition().accountsPartial({
        owner: s.owner, market, feed: new PublicKey(m.feed), vault: new PublicKey(m.vault), position: pda.pos(market, s.owner, isLong),
        ownerUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).rpc();
      refresh(); q.refetch();
    } catch (e) { setErr(humanError(e)); } finally { setBusy(null); }
  };
  return (
    <div className="card p-4">
      <h3 className="font-semibold mb-2">Your positions on {city}</h3>
      {q.data.map((p) => (
        <div key={String(p.isLong)} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center text-sm num border-t border-line py-2 first:border-0">
          <span className={p.isLong ? "text-up" : "text-down"}>{p.isLong ? "▲ LONG" : "▼ SHORT"} {(p.size / Math.max(1, p.collateral)).toFixed(1)}×</span>
          <span>size {usd(p.size)}</span>
          <span>entry {usd(p.entry)}</span>
          <span className={p.upnl >= 0 ? "text-up" : "text-down"}>PnL {usd(p.upnl, 2)}</span>
          <span className={`relative ${p.rent >= 0 ? "text-gold" : "text-down"}`}>
            {p.rent > 0 && <span className="coin absolute -top-2 left-0" aria-hidden>🪙</span>}rent {usd(p.rent, 4)}
          </span>
          <button className="btn bg-panel-2 text-xs" disabled={!!busy} onClick={() => close(p.isLong)}>{busy === (p.isLong ? "long" : "short") ? "Closing…" : "Close"}</button>
        </div>
      ))}
      {err && <p className="text-down text-sm">{err}</p>}
    </div>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */
