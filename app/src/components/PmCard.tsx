"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BN, humanError, pda, programs, PublicKey } from "@/chain";
import { leff, priceYes, quoteBuy } from "@/chain/math";
import { question, type PmView } from "@/lib/pm";
import { usd } from "@/lib/data";
import { cuIx, SYS, TOKEN, useRefresh, useSigner } from "@/lib/wallet";

/** One "next print" market: pm-AMM odds, volume, countdown, and a buy YES / NO box with a live quote. */
export default function PmCard({ m, city, unit = "USD", onPick, picked }: { m: PmView; city: string; unit?: string; onPick?: (yes: boolean) => void; picked?: boolean | null }) {
  const s = useSigner();
  const refresh = useRefresh();
  const [amt, setAmt] = useState(10);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const now = Date.now() / 1000;
  const le = leff(m.l, m.expiryTs - now);
  const qYes = quoteBuy(true, m.d, le, amt * 0.998), qNo = quoteBuy(false, m.d, le, amt * 0.998);
  const curve = Array.from({ length: 9 }, (_, i) => priceYes(m.d + (i - 4) * m.l * 0.45, le));
  const curvePoints = curve.map((p, i) => `${(i / (curve.length - 1)) * 100},${30 - p * 26}`).join(" ");
  const daysLeft = Math.max(0, (m.expiryTs - now) / 86400);
  const closed = m.resolved || daysLeft <= 0;
  // P4: winners must be able to collect. Read this wallet's shares in the market once it resolves.
  const sharesQ = useQuery({
    queryKey: ["pm-shares", m.key, s?.owner.toBase58()],
    enabled: !!s && m.resolved,
    queryFn: async () => (await programs().predict.account.userShares.fetchNullable(pda.shares(new PublicKey(m.key), s!.owner))) as { yes: { toString(): string }; no: { toString(): string } } | null,
  });
  const held = sharesQ.data ? Number(sharesQ.data.yes.toString()) + Number(sharesQ.data.no.toString()) : 0;
  const redeemable = m.resolved && held > 0 && !!s?.usdcAta;
  const reference = unit === "USD" ? usd(m.refValue) : `${m.refValue.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${unit}`;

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

  const redeem = async () => {
    if (!s?.usdcAta) return;
    setBusy(true); setMsg(null);
    try {
      const market = new PublicKey(m.key);
      await s.p.predict.methods.redeem().accountsPartial({
        owner: s.owner, market, vault: new PublicKey(m.vault), shares: pda.shares(market, s.owner),
        userUsdc: s.usdcAta, tokenProgram: TOKEN,
      }).preInstructions([cuIx()]).rpc();
      setMsg({ ok: true, text: m.voided ? "Redeemed at $0.50 per share (market voided)" : "Redeemed winning shares" });
      refresh(); sharesQ.refetch();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(false); }
  };

  return (
    <div className="card p-4 space-y-3 rise">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <div className="font-semibold">{question(m, city)}</div>
          <div className="text-xs text-muted num mt-0.5">
            vs {reference} · print round {m.roundTarget} · {m.resolved ? "resolved" : daysLeft <= 0 ? "expired · awaiting keeper" : `${daysLeft.toFixed(1)} days left`} · volume {usd(m.volume)}
          </div>
        </div>
        <div className="text-right">
          <div className={`text-2xl font-bold num ${m.pYes >= 0.5 ? "text-up" : "text-down"}`}>{Math.round(m.pYes * 100)}%</div>
          <div className="text-[11px] text-muted">chance of YES</div>
        </div>
      </div>
      <div className="h-1.5 rounded bg-down/40 overflow-hidden"><div className="h-full bg-up" style={{ width: `${m.pYes * 100}%` }} /></div>
      {!m.resolved && <div className="rounded-lg bg-panel-2/55 px-3 py-2"><div className="flex justify-between text-[10px] uppercase tracking-wide text-muted"><span>pm-AMM probability curve</span><span>indicative depth · current {Math.round(m.pYes * 100)}%</span></div><svg viewBox="0 0 100 34" preserveAspectRatio="none" className="w-full h-9 mt-1" role="img" aria-label={`Indicative pm-AMM probability curve; current YES probability ${Math.round(m.pYes * 100)} percent`}><line x1="0" y1="17" x2="100" y2="17" stroke="var(--line)" strokeDasharray="2 3"/><polyline points={curvePoints} fill="none" stroke="var(--accent)" strokeWidth="1.7" vectorEffect="non-scaling-stroke"/><circle cx="50" cy={30 - m.pYes * 26} r="2.2" fill="var(--accent)" vectorEffect="non-scaling-stroke"/></svg></div>}
      {m.resolved ? (
        <div className="space-y-2">
          {m.voided ? (
            <p className="text-sm font-semibold text-muted">Voided. Every YES and NO share redeems at $0.50.</p>
          ) : (
            <p className={`text-sm font-semibold ${m.outcomeYes ? "text-up" : "text-down"}`}>Resolved {m.outcomeYes ? "YES" : "NO"} at {usd(m.resolvedValue)}</p>
          )}
          {redeemable && <button className="btn w-full bg-accent text-bg" disabled={busy} onClick={redeem}>{busy ? "Redeeming…" : `Redeem ${held.toFixed(2)} shares`}</button>}
        </div>
      ) : onPick && !closed ? (
        <div className="flex gap-2">
          <button className={`btn flex-1 ${picked === true ? "bg-up text-bg" : "bg-panel-2"}`} onClick={() => onPick(true)}>Pick YES</button>
          <button className={`btn flex-1 ${picked === false ? "bg-down text-bg" : "bg-panel-2"}`} onClick={() => onPick(false)}>Pick NO</button>
        </div>
      ) : closed ? <p className="text-sm text-muted">Trading is closed. This market remains listed until its oracle result is resolved or voided.</p> : (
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
