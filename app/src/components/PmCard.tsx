"use client";
import { useState } from "react";
import { BN, humanError, pda, PublicKey } from "@/chain";
import { leff, quoteBuy } from "@/chain/math";
import { question, type PmView } from "@/lib/pm";
import { usd } from "@/lib/data";
import { cuIx, SYS, TOKEN, useRefresh, useSigner } from "@/lib/wallet";

/** One "next print" market: pm-AMM odds, volume, countdown, and a buy YES / NO box with a live quote. */
export default function PmCard({ m, city, onPick, picked }: { m: PmView; city: string; onPick?: (yes: boolean) => void; picked?: boolean | null }) {
  const s = useSigner();
  const refresh = useRefresh();
  const [amt, setAmt] = useState(10);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const now = Date.now() / 1000;
  const le = leff(m.l, m.expiryTs - now);
  const qYes = quoteBuy(true, m.d, le, amt * 0.998), qNo = quoteBuy(false, m.d, le, amt * 0.998);
  const daysLeft = Math.max(0, (m.expiryTs - now) / 86400);
  const closed = m.resolved || daysLeft <= 0;

  const buy = async (yes: boolean) => {
    if (!s?.usdcAta) return;
    setBusy(true); setMsg(null);
    try {
      const market = new PublicKey(m.key);
      await s.p.predict.methods.buy(yes, new BN(Math.round(amt * 1e6)), new BN(0)).accountsPartial({
        owner: s.owner, market, feed: new PublicKey(m.feed), vault: new PublicKey(m.vault), shares: pda.shares(market, s.owner),
        userUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).preInstructions([cuIx()]).rpc();
      setMsg({ ok: true, text: `Bought ${yes ? "YES" : "NO"} for ${usd(amt)}` });
      refresh();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(false); }
  };

  return (
    <div className="card p-4 space-y-3 rise">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <div className="font-semibold">{question(m, city)}</div>
          <div className="text-xs text-muted num mt-0.5">
            vs {usd(m.refValue)} · print round {m.roundTarget} · {m.resolved ? "resolved" : `${daysLeft.toFixed(1)} days left`} · volume {usd(m.volume)}
          </div>
        </div>
        <div className="text-right">
          <div className={`text-2xl font-bold num ${m.pYes >= 0.5 ? "text-up" : "text-down"}`}>{Math.round(m.pYes * 100)}%</div>
          <div className="text-[11px] text-muted">chance of YES</div>
        </div>
      </div>
      <div className="h-1.5 rounded bg-down/40 overflow-hidden"><div className="h-full bg-up" style={{ width: `${m.pYes * 100}%` }} /></div>
      {m.resolved ? (
        <p className={`text-sm font-semibold ${m.outcomeYes ? "text-up" : "text-down"}`}>Resolved {m.outcomeYes ? "YES" : "NO"} at {usd(m.resolvedValue)}</p>
      ) : onPick ? (
        <div className="flex gap-2">
          <button className={`btn flex-1 ${picked === true ? "bg-up text-bg" : "bg-panel-2"}`} onClick={() => onPick(true)}>Pick YES</button>
          <button className={`btn flex-1 ${picked === false ? "bg-down text-bg" : "bg-panel-2"}`} onClick={() => onPick(false)}>Pick NO</button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Stake</span>
            <input type="number" min={0.1} value={amt} onChange={(e) => setAmt(Math.max(0.1, Number(e.target.value)))}
              className="w-24 bg-bg border border-line rounded-lg px-2 py-1 num" aria-label="Stake in USDC" />
            <span className="text-xs text-muted num">YES → {qYes.shares.toFixed(2)} shares (pays {usd(qYes.shares, 2)}) · NO → {qNo.shares.toFixed(2)}</span>
          </div>
          <div className="flex gap-2">
            <button className="btn flex-1 bg-up text-bg" disabled={!s || busy || closed} onClick={() => buy(true)}>Buy YES</button>
            <button className="btn flex-1 bg-down text-bg" disabled={!s || busy || closed} onClick={() => buy(false)}>Buy NO</button>
          </div>
          {!s && <p className="text-xs text-muted">Connect a wallet to trade.</p>}
        </>
      )}
      {msg && <p className={`text-sm ${msg.ok ? "text-up" : "text-down"}`} role="status">{msg.text}</p>}
    </div>
  );
}
