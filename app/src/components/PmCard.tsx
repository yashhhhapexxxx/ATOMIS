"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BN, humanError, pda, programs, PublicKey } from "@/chain";
import { leff, priceYes, quoteBuy } from "@/chain/math";
import { printOut, question, useNow, type PmView } from "@/lib/pm";
import { usd } from "@/lib/data";
import { cuIx, SYS, TOKEN, useRefresh, useSigner } from "@/lib/wallet";

/** One "next print" market: pm-AMM odds, volume, countdown, and a buy YES / NO box with a live quote. */
export default function PmCard({ m, city, unit = "USD", onPick, picked, header = true }: { m: PmView; city: string; unit?: string; onPick?: (yes: boolean) => void; picked?: boolean | null; header?: boolean }) {
  const s = useSigner();
  const refresh = useRefresh();
  const [amt, setAmt] = useState(10);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const now = useNow();
  const le = leff(m.l, m.expiryTs - now);
  const qYes = quoteBuy(true, m.d, le, amt * 0.998), qNo = quoteBuy(false, m.d, le, amt * 0.998);
  const curve = Array.from({ length: 9 }, (_, i) => priceYes(m.d + (i - 4) * m.l * 0.45, le));
  const curvePoints = curve.map((p, i) => `${(i / (curve.length - 1)) * 100},${30 - p * 26}`).join(" ");
  const daysLeft = Math.max(0, (m.expiryTs - now) / 86400);
  const closed = m.resolved || daysLeft <= 0 || printOut(m);
  // P4: winners must be able to collect. Read this wallet's shares in the market once it resolves.
  const sharesQ = useQuery({
    queryKey: ["pm-shares", m.key, s?.owner.toBase58()],
    enabled: !!s,
    queryFn: async () => (await programs().predict.account.userShares.fetchNullable(pda.shares(new PublicKey(m.key), s!.owner))) as { yes: { toString(): string }; no: { toString(): string } } | null,
  });
  // shares are stored in 1e6 units (one share pays $1 if it wins)
  const heldYes = sharesQ.data ? Number(sharesQ.data.yes.toString()) / 1e6 : 0;
  const heldNo = sharesQ.data ? Number(sharesQ.data.no.toString()) / 1e6 : 0;
  const held = heldYes + heldNo;
  const [mode, setMode] = useState<"buy" | "sell">("buy");
  const [side, setSide] = useState<boolean>(true);
  const [sellPct, setSellPct] = useState(100);
  const q = side ? qYes : qNo;
  const avg = q.shares > 0 ? amt / q.shares : 0;
  const heldSide = side ? heldYes : heldNo;
  const sellShares = (heldSide * sellPct) / 100;
  const sellEst = sellShares * (side ? m.pYes : 1 - m.pYes) * 0.998; // ≈ spot value less fee; min_usdc guards the fill
  const redeemable = m.resolved && held > 0 && !!s?.usdcAta;
  const reference = unit === "USD" ? usd(m.refValue) : `${m.refValue.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${unit}`;

  const buy = async (yes: boolean) => {
    if (!s?.usdcAta) return;
    setBusy(true); setMsg(null);
    try {
      const market = new PublicKey(m.key);
      const minShares = Math.floor((yes ? qYes : qNo).shares * 0.98 * 1e6); // 2% slippage guard
      await s.p.predict.methods.buy(yes, new BN(Math.round(amt * 1e6)), new BN(minShares)).accountsPartial({
        owner: s.owner, market, feed: new PublicKey(m.feed), vault: new PublicKey(m.vault), shares: pda.shares(market, s.owner),
        userUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).preInstructions([cuIx()]).rpc();
      setMsg({ ok: true, text: `Bought ${yes ? "YES" : "NO"} for ${usd(amt)}` });
      refresh(); sharesQ.refetch();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(false); }
  };

  const sell = async (yes: boolean) => {
    if (!s?.usdcAta || sellShares <= 0) return;
    setBusy(true); setMsg(null);
    try {
      const market = new PublicKey(m.key);
      const raw = sellPct === 100 ? new BN((yes ? sharesQ.data!.yes : sharesQ.data!.no).toString()) : new BN(Math.floor(sellShares * 1e6));
      await s.p.predict.methods.sell(yes, raw, new BN(Math.floor(sellEst * 0.95 * 1e6))).accountsPartial({
        owner: s.owner, market, feed: new PublicKey(m.feed), vault: new PublicKey(m.vault), shares: pda.shares(market, s.owner),
        userUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).preInstructions([cuIx()]).rpc();
      setMsg({ ok: true, text: `Sold ${sellShares.toFixed(2)} ${yes ? "YES" : "NO"} shares` });
      refresh(); sharesQ.refetch();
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

  const cents = (p: number) => `${(p * 100).toFixed(1)}¢`;

  return (
    <div className="overflow-hidden rounded-[22px] border border-line bg-white shadow-[0_20px_60px_-30px_rgba(232,170,182,0.45)]">
      {header && (
      <div className="space-y-2 p-4 pb-3">
        <div className="flex items-start gap-3">
          <div className="flex-1 font-semibold leading-snug">{question(m, city)}</div>
          <div className="text-right">
            <div className={`num text-2xl font-bold ${m.pYes >= 0.5 ? "text-up" : "text-down"}`}>{Math.round(m.pYes * 100)}%</div>
            <div className="text-[10px] text-muted">chance</div>
          </div>
        </div>
        <div className="text-xs text-muted num">
          vs {reference} · round {m.roundTarget} · {m.resolved ? "resolved" : closed ? "CLOSED" : `${daysLeft.toFixed(1)} days left`} · vol {usd(m.volume)}
        </div>
        {!m.resolved && <svg viewBox="0 0 100 34" preserveAspectRatio="none" className="h-8 w-full" role="img" aria-label={`pm-AMM curve, YES ${Math.round(m.pYes * 100)} percent`}><line x1="0" y1="17" x2="100" y2="17" stroke="var(--line)" strokeDasharray="2 3"/><polyline points={curvePoints} fill="none" stroke="var(--accent)" strokeWidth="1.7" vectorEffect="non-scaling-stroke"/><circle cx="50" cy={30 - m.pYes * 26} r="2.2" fill="var(--accent)" vectorEffect="non-scaling-stroke"/></svg>}
      </div>
      )}

      {m.resolved ? (
        <div className="space-y-2 border-t border-line p-4">
          {m.voided ? <p className="text-sm font-semibold text-muted">Voided. Every YES and NO share redeems at $0.50.</p>
            : <p className={`text-sm font-semibold ${m.outcomeYes ? "text-up" : "text-down"}`}>Resolved {m.outcomeYes ? "YES" : "NO"} at {usd(m.resolvedValue)}</p>}
          {redeemable && <button className="w-full rounded-2xl py-3 font-bold text-[#2b2118]" style={{ background: "linear-gradient(120deg,#e0b45c 0%,#d6a27c 60%,#e8aab6 100%)" }} disabled={busy} onClick={redeem}>{busy ? "Redeeming…" : `Redeem ${held.toFixed(2)} shares`}</button>}
        </div>
      ) : onPick && !closed ? (
        <div className="flex gap-2 border-t border-line p-4">
          <button className={`btn flex-1 ${picked === true ? "bg-up text-white" : "bg-panel-2"}`} onClick={() => onPick(true)}>Pick YES {cents(m.pYes)}</button>
          <button className={`btn flex-1 ${picked === false ? "bg-down text-white" : "bg-panel-2"}`} onClick={() => onPick(false)}>Pick NO {cents(1 - m.pYes)}</button>
        </div>
      ) : closed ? <p className="border-t border-line p-4 text-sm text-muted">{printOut(m) ? "Trading is closed: the print is out and the oracle is settling this market." : "Trading is closed. The market stays listed until the oracle resolves or voids it."}</p> : (
        <>
          <div className="flex items-center justify-between border-t border-line px-4 pt-3">
            <div className="flex gap-4 text-lg font-bold">
              {(["buy", "sell"] as const).map((k) => (
                <button key={k} onClick={() => setMode(k)} className={`pb-2 text-sm font-bold tracking-[1.2px] ${mode === k ? "border-b-2 border-[#af8e5b]" : "text-muted"}`}>{k === "buy" ? "BUY" : "SELL"}</button>
              ))}
            </div>
            <span className="pb-2 text-xs font-bold tracking-[1.2px]" title="Fills against the pm-AMM pool. Limit orders are not supported on-chain yet.">DOLLARS</span>
          </div>
          <div className="space-y-3 p-3">
            <div className="grid grid-cols-2 gap-1 rounded-full bg-[#f8f1e7] p-1" role="radiogroup" aria-label="Outcome">
              <button role="radio" aria-checked={side} onClick={() => setSide(true)} className={`rounded-full py-2.5 text-sm font-semibold ${side ? "bg-up text-white" : "text-muted"}`}>YES {cents(m.pYes)}</button>
              <button role="radio" aria-checked={!side} onClick={() => setSide(false)} className={`rounded-full py-2.5 text-sm font-semibold ${!side ? "bg-down text-white" : "text-muted"}`}>NO {cents(1 - m.pYes)}</button>
            </div>
            {mode === "buy" ? (
              <div className="rounded-2xl bg-panel-2/60 px-3 pb-3 pt-4 text-center">
                <div className="text-sm font-semibold">Amount</div>
                <label className="mt-2 flex items-baseline justify-center">
                  <span className="text-4xl font-bold text-muted/60">$</span>
                  <input type="number" inputMode="decimal" min={0.1} value={amt} onChange={(e) => setAmt(Math.max(0, Number(e.target.value)))}
                    aria-label="Stake in USDC" className="num bg-transparent text-5xl font-bold outline-none text-center" style={{ width: `${Math.max(2, String(amt).length + 0.5)}ch` }} />
                </label>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {[1, 20, 100].map((v) => <button key={v} onClick={() => setAmt((a) => Math.round((a + v) * 100) / 100)} className="rounded-lg border border-line bg-panel px-3 py-1.5 text-xs font-semibold hover:border-text/30">+${v}</button>)}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-panel-2/60 px-3 pb-3 pt-4 text-center">
                <div className="text-sm font-semibold">Shares to sell</div>
                <div className="num mt-2 text-5xl font-bold">{sellShares.toFixed(2)}</div>
                <div className="text-[11px] text-muted num">you hold {heldSide.toFixed(2)} {side ? "YES" : "NO"}</div>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {[25, 50, 75, 100].map((v) => <button key={v} onClick={() => setSellPct(v)} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${sellPct === v ? "border-text bg-panel" : "border-line bg-panel"}`}>{v === 100 ? "Max" : `${v}%`}</button>)}
                </div>
              </div>
            )}
          </div>
          <div className="space-y-3 border-t border-line p-4">
            <div className="flex items-end justify-between">
              <div>
                <div className="font-semibold">{mode === "buy" ? "Max payout" : "You receive ≈"}</div>
                {mode === "buy" && <div className="text-xs text-muted num">Odds · {Math.round((side ? m.pYes : 1 - m.pYes) * 100)}% chance</div>}
                <div className="text-[11px] text-muted num">{mode === "buy" ? `Avg. price ${cents(avg)} · ${q.shares.toFixed(2)} shares` : `at ${cents(side ? m.pYes : 1 - m.pYes)}, before price impact`}</div>
              </div>
              <div className="num text-3xl font-bold text-up">{usd(mode === "buy" ? q.shares : sellEst, 2)}</div>
            </div>
            {!s ? <p className="text-center text-xs text-muted">Connect a wallet to trade.</p> :
              <button className="w-full rounded-2xl py-4 text-base font-bold text-[#2b2118] disabled:opacity-50" style={{ background: "linear-gradient(120deg,#e0b45c 0%,#d6a27c 60%,#e8aab6 100%)" }} disabled={busy || (mode === "buy" ? amt < 0.1 : sellShares <= 0)}
                onClick={() => (mode === "buy" ? buy(side) : sell(side))}>
                {busy ? "Confirm in wallet…" : mode === "buy" ? `Buy ${side ? "Yes" : "No"}` : sellShares <= 0 ? `No ${side ? "YES" : "NO"} shares` : `Sell ${side ? "Yes" : "No"}`}
              </button>}
          </div>
        </>
      )}
      {msg && <p className={`px-4 pb-4 text-sm ${msg.ok ? "text-up" : "text-down"}`} role="status">{msg.text}</p>}
    </div>
  );
}
