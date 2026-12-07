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
const CHIPS = [1, 5, 10, 100] as const;

/** Order card: Long / Short toggle, big amount, quick-add chips, leverage, live preview, one CTA.
 *  Market orders only: blocks_perps fills at the mark against the LP vault (no order book). */
export default function TradePanel({ m, city }: { m: LiveMarket; city: string }) {
  const s = useSigner();
  const bal = useUsdcBalance();
  const refresh = useRefresh();
  const [isLong, setLong] = useState(true);
  const [coll, setColl] = useState(100);
  const [lev, setLev] = useState(Math.min(3, m.maxLev));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const levMax = Math.max(1, m.maxLev);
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
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 pt-3">
        <div className="flex gap-4 text-lg font-bold">
          <span className="border-b-2 border-text pb-2">Trade</span>
        </div>
        <span className="pb-2 text-sm font-semibold" title="Fills at the mark price against the LP vault. Limit and stop orders are not supported on-chain yet.">Market ▾</span>
      </div>
      <div className="space-y-3 p-3">
        {/* side toggle */}
        <div className="grid grid-cols-2 gap-1 rounded-full bg-panel-2 p-1" role="radiogroup" aria-label="Side">
          <button role="radio" aria-checked={isLong} onClick={() => setLong(true)}
            className={`rounded-full py-2.5 text-sm font-semibold transition ${isLong ? "bg-up/15 text-up shadow-sm" : "text-muted"}`}>
            Long {usd(m.mark)}
          </button>
          <button role="radio" aria-checked={!isLong} onClick={() => setLong(false)}
            className={`rounded-full py-2.5 text-sm font-semibold transition ${!isLong ? "bg-down/15 text-down shadow-sm" : "text-muted"}`}>
            Short {usd(m.mark)}
          </button>
        </div>

        {/* amount */}
        <div className="rounded-2xl bg-panel-2/60 px-3 pb-3 pt-4 text-center">
          <div className="text-sm font-semibold">Collateral</div>
          <label className="mt-2 flex items-baseline justify-center">
            <span className="text-4xl font-bold text-muted/60">$</span>
            <input type="number" inputMode="decimal" min={1} value={coll} aria-label="Collateral in USDC"
              onChange={(e) => setColl(Math.max(0, Number(e.target.value)))}
              className="num w-[5.5ch] bg-transparent text-5xl font-bold outline-none text-center" style={{ width: `${Math.max(2, String(coll).length + 0.5)}ch` }} />
          </label>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {CHIPS.map((v) => (
              <button key={v} onClick={() => setColl((c) => Math.round((c + v) * 100) / 100)} className="rounded-lg bg-panel px-3 py-1.5 text-xs font-semibold border border-line hover:border-text/30">+${v}</button>
            ))}
            <button onClick={() => setColl(Math.max(1, Math.floor(balance)))} className="rounded-lg bg-panel px-3 py-1.5 text-xs font-semibold border border-line hover:border-text/30">Max</button>
          </div>
          <div className="mt-2 text-[11px] text-muted num">wallet {bal.data != null ? usd(bal.data, 2) : "–"}</div>
        </div>

        {/* leverage */}
        <label className="block px-1 text-sm">
          <div className="flex justify-between"><span className="text-muted">Leverage</span><span className="num font-semibold">{lev}×</span></div>
          <input type="range" min={1} max={levMax} value={Math.min(lev, levMax)} onChange={(e) => setLev(Number(e.target.value))}
            className="w-full accent-[var(--accent)]" aria-label="Leverage" />
          <div className="flex justify-between text-[10px] text-muted num">{Array.from({ length: levMax }, (_, i) => <span key={i}>{i + 1}×</span>)}</div>
        </label>
      </div>

      {/* preview + CTA */}
      <div className="space-y-3 border-t border-line p-4">
        <div className="flex items-end justify-between">
          <div>
            <div className="font-semibold">Position size</div>
            <div className="text-[11px] text-muted num">entry {usd(m.mark)} · liq ≈ {usd(Math.max(0, liq))}</div>
          </div>
          <div className={`num text-3xl font-bold ${isLong ? "text-up" : "text-down"}`}>{usd(size)}</div>
        </div>
        <dl className="grid grid-cols-2 gap-y-1 text-xs num">
          <dt className="text-muted">Fee</dt><dd className="text-right">{feeWaived ? <span className="text-up">waived (contrarian)</span> : usd(fee, 2)}</dd>
          <dt className="text-muted">Funding / yr</dt><dd className={`text-right ${carryYr >= 0 ? "text-up" : "text-down"}`}>{carryYr >= 0 ? "+" : ""}{usd(carryYr, 2)}</dd>
        </dl>
        {!s ? <div className="[&_button]:!w-full [&_button]:!justify-center"><WalletMultiButton /></div> :
          <button className={`btn w-full py-3 text-base ${isLong ? "bg-up" : "bg-down"} text-white`} disabled={busy || m.paused || !s.usdcAta || insufficient || !bal.isSuccess || coll < 1} onClick={submit}>
            {m.paused ? "Feed paused" : busy ? "Confirm in wallet…" : insufficient ? "Insufficient USDC" : !bal.isSuccess ? "Loading balance…" : coll < 1 ? "Enter an amount" : `${isLong ? "Long" : "Short"} ${city}`}
          </button>}
        {msg && <p className={`text-sm ${msg.ok ? "text-up" : "text-down"}`} role="status">{msg.text}</p>}
        <p className="text-[11px] text-muted">Market order at the mark price. Partial liquidation starts below 10% maintenance margin.</p>
      </div>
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
