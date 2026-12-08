"use client";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CaretRight, Check } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import ConnectWallet from "./ConnectWallet";
import { BN, fx, humanError, num, pda, PublicKey, withTimeout } from "@/chain";
import { pnl } from "@/chain/math";
import { usd, type LiveMarket } from "@/lib/data";
import { SYS, TOKEN, useRefresh, useSigner, useUsdcBalance } from "@/lib/wallet";
import { CTA_GRAD, Cta, InfoRows, Notice } from "@/components/kit";
import Faucet from "@/components/Faucet";

const MAINT = 0.10;
const FEE = 0.0005;
const MOVES = [-20, -10, -5, 5, 10, 20];
const mood = (lev: number, max: number) => (lev <= 1 ? "Calm" : lev <= Math.max(2, max / 2) ? "Relaxed" : lev < max ? "Bold" : "Max");

/** Order card: steps, Trade / Positions / Account tabs, direction, amount, boost, liquidation line,
 *  "what if it moves", one CTA. Market orders only: blocks_perps fills at the mark against the LP vault. */
export default function TradePanel({ m, city }: { m: LiveMarket; city: string }) {
  const s = useSigner();
  const bal = useUsdcBalance();
  const refresh = useRefresh();
  const [tab, setTab] = useState<"trade" | "positions" | "account">("trade");
  const [isLong, setLong] = useState(true);
  const [coll, setColl] = useState(0);
  const [levPick, setLev] = useState(2);
  const [whatIf, setWhatIf] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const levMax = Math.max(1, m.maxLev);
  const lev = Math.min(Math.max(1, levPick), levMax);             // never above what the program accepts right now
  const size = coll * lev;
  const balance = bal.data ?? 0;
  const insufficient = !!s && bal.data != null && coll > balance;
  const side = isLong ? m.oiLong : m.oiShort, other = isLong ? m.oiShort : m.oiLong;
  const capRoom = Math.max(0, m.cap - side);                       // per-side open-interest cap still free
  const maxColl = Math.max(0, Math.min(balance, capRoom / lev));
  const feeWaived = size > 0 && side + size <= other;               // contrarian bonus: still the smaller side
  const fee = feeWaived ? 0 : size * FEE;
  const liq = isLong ? m.mark * (1 + (MAINT * size - coll) / Math.max(size, 1e-9)) : m.mark * (1 - (MAINT * size - coll) / Math.max(size, 1e-9));
  const liqMove = size > 0 ? Math.abs(liq / m.mark - 1) * 100 : (1 - MAINT) / lev * 100;
  const carryYr = (isLong ? m.longApr : -m.longApr) * size;
  const moveOn = (pctMove: number) => (isLong ? 1 : -1) * size * (pctMove / 100);

  const submit = async () => {
    if (!s?.usdcAta) return;
    setBusy(true); setMsg(null);
    try {
      const market = new PublicKey(m.market);
      const sig: string = await withTimeout<string>(s.p.perps.methods.openPosition(isLong, new BN(Math.round(coll * 1e6)), lev).accountsPartial({
        owner: s.owner, market, feed: new PublicKey(m.feed), vault: new PublicKey(m.vault), position: pda.pos(market, s.owner, isLong),
        ownerUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).rpc());
      setMsg({ ok: true, text: `Opened ${isLong ? "long" : "short"} ${usd(size)} on ${city}. tx ${sig.slice(0, 8)}…` });
      refresh();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(false); }
  };

  const steps = [
    { n: 1, label: "Connect", done: !!s },
    { n: 2, label: "Add USDC", done: balance > 0 },
    { n: 3, label: "Make your call", done: coll >= 1 },
    { n: 4, label: "Cash in", done: false },
  ];
  const current = steps.find((x) => !x.done)?.n ?? 4;

  return (
    <div className="space-y-3">
      {/* step bar */}
      <ol className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-line bg-surface px-3 py-3 text-xs">
        {steps.map((x, i) => (
          <li key={x.n} className="flex shrink-0 items-center gap-2">
            <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold ${x.done ? "bg-[var(--primary)] text-[var(--on-primary)]" : x.n === current ? "text-[var(--dark)]" : "border border-line text-muted"}`}
              style={!x.done && x.n === current ? { background: CTA_GRAD } : undefined}>{x.done ? <Check size={14} weight="bold" aria-hidden /> : x.n}</span>
            <span className={x.n === current ? "font-semibold" : "text-muted"}>{x.label}</span>
            {i < steps.length - 1 && <CaretRight size={12} className="text-muted" aria-hidden />}
          </li>
        ))}
      </ol>

      {/* Trade / Positions / Account */}
      <div className="grid grid-cols-3 gap-1 rounded-full border border-line bg-surface p-1">
        {(["trade", "positions", "account"] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-full py-2 text-sm font-semibold capitalize transition ${tab === k ? "bg-[var(--surface-sunk)] text-text shadow-sm" : "text-muted hover:text-text"}`}>{k}</button>
        ))}
      </div>

      <div className="space-y-5 rounded-[22px] border border-line bg-surface p-5 shadow-[0_20px_60px_-30px_rgba(232,170,182,0.45)]">
        {tab === "positions" && <Positions m={m} city={city} bare empty={<p className="py-6 text-center text-sm text-muted">{s ? `No open position on ${city}.` : "Connect a wallet to see positions."}</p>} />}

        {tab === "account" && (
          <div className="space-y-4">
            <InfoRows rows={[
              { label: "Wallet", value: s ? `${s.owner.toBase58().slice(0, 4)}…${s.owner.toBase58().slice(-4)}` : "Not connected" },
              { label: "USDC balance", value: bal.data != null ? usd(bal.data, 2) : "–" },
              { label: "Max margin here", value: `${usd(maxColl, 2)} at ${lev}×` },
            ]} />
            <div className="flex flex-wrap items-center gap-2">{s ? <Faucet /> : <ConnectWallet />}<Link href="/portfolio" className="ml-auto text-sm font-semibold text-[var(--brass-text)] hover:underline">Portfolio <ArrowRight size={14} className="inline-block align-[-2px]" aria-hidden /></Link></div>
          </div>
        )}

        {tab === "trade" && (
          <>
            <div>
              <div className="mb-2 text-sm font-semibold">Direction</div>
              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--surface-sunk)]/70 p-1">
                <button onClick={() => setLong(true)} aria-pressed={isLong} className={`rounded-xl py-3 text-sm font-semibold transition ${isLong ? "text-[var(--dark)] shadow-sm" : "text-muted"}`} style={isLong ? { background: CTA_GRAD } : undefined}><ArrowUpRight size={16} className="inline-block align-[-2px]" aria-hidden /> {city} goes up</button>
                <button onClick={() => setLong(false)} aria-pressed={!isLong} className={`rounded-xl py-3 text-sm font-semibold transition ${!isLong ? "bg-[var(--primary)] text-[var(--on-primary)] shadow-sm" : "text-muted"}`}><ArrowDownRight size={16} className="inline-block align-[-2px]" aria-hidden /> {city} goes down</button>
              </div>
            </div>

            <div>
              <div className="mb-2 text-sm font-semibold">Amount</div>
              <label className="flex items-center rounded-2xl border border-line bg-[var(--bg)] px-4 py-3">
                <span className="text-xl text-muted">$</span>
                <input type="number" inputMode="decimal" min={0} value={coll || ""} placeholder="0.00" aria-label="Margin in USDC"
                  onChange={(e) => setColl(Math.max(0, Number(e.target.value)))} className="num ml-1 w-full bg-transparent text-xl font-semibold outline-none placeholder:text-[var(--text-2)]" />
                <span className="text-sm font-semibold">USDC</span>
              </label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[0.25, 0.5, 1].map((f) => (
                  <button key={f} disabled={!maxColl} onClick={() => setColl(Math.floor(maxColl * f * 100) / 100)} className="rounded-lg bg-[var(--surface-sunk)]/70 py-2 text-xs font-semibold text-muted hover:text-[var(--brass-text)] disabled:opacity-40">{f === 1 ? "Max" : `${f * 100}%`}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">Max margin {usd(maxColl, 2)} at {lev}×{capRoom / lev < balance ? " (limited by LP capacity right now)" : ""}.</p>
            </div>

            <div>
              <div className="mb-2 flex items-baseline justify-between"><span className="text-sm font-semibold">Boost</span><span className="text-xs text-muted">{mood(lev, levMax)} <b className="num ml-1 text-xl text-text">{lev}×</b></span></div>
              <p className="mb-2 text-xs text-muted">Highest allowed now: <b className="num text-text">{levMax}×</b> · {m.maxLevReason}.</p>
              <input type="range" min={1} max={levMax} value={lev} onChange={(e) => setLev(Number(e.target.value))} className="w-full accent-[var(--brass)]" aria-label="Leverage" />
              <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: `repeat(${levMax}, minmax(0,1fr))` }}>
                {Array.from({ length: levMax }, (_, i) => i + 1).map((l) => (
                  <button key={l} onClick={() => setLev(l)} className={`rounded-lg py-2 text-xs font-semibold ${lev === l ? "bg-surface text-text shadow-[inset_0_0_0_1.5px_var(--brass)]" : "bg-[var(--surface-sunk)]/70 text-muted"}`}>{l}×</button>
                ))}
              </div>
              <p className="mt-3 text-sm font-semibold">Liquidation if {city} {isLong ? "falls" : "rises"} {liqMove.toFixed(1)}%{size > 0 ? `, near ${usd(Math.max(0, liq))}` : ""}</p>
              <p className="text-xs text-muted">Every 1% {city} {isLong ? "rises" : "falls"} moves your stake about {lev.toFixed(1)}%.</p>
            </div>

            <div className="rounded-2xl bg-[var(--predict-tint)]">
              <button onClick={() => setWhatIf(!whatIf)} className="flex w-full items-center justify-between px-4 py-3 text-sm">
                <span className="font-semibold">What if {city} moves?</span>
                <span className="num text-xs"><span className="text-muted">+5%</span> <b className={moveOn(5) >= 0 ? "text-up" : "text-down"}>{moveOn(5) >= 0 ? "+" : "−"}{usd(Math.abs(moveOn(5)), 2)}</b> <span className="text-[var(--predict)]">Liq. near {isLong ? "−" : "+"}{liqMove.toFixed(0)}%</span> {whatIf ? "▴" : "▾"}</span>
              </button>
              {whatIf && (
                <div className="grid grid-cols-3 gap-2 px-4 pb-4 sm:grid-cols-6">
                  {MOVES.map((mv) => { const v = moveOn(mv); const dead = (isLong ? -mv : mv) >= liqMove && size > 0; return (
                    <div key={mv} className="rounded-xl bg-surface px-2 py-2 text-center">
                      <div className="text-[11px] text-muted num">{mv > 0 ? "+" : ""}{mv}%</div>
                      <div className={`num text-sm font-semibold ${dead ? "text-[var(--predict)]" : v >= 0 ? "text-up" : "text-down"}`}>{dead ? "Liq." : `${v >= 0 ? "+" : "−"}${usd(Math.abs(v), 2)}`}</div>
                    </div>
                  ); })}
                </div>
              )}
            </div>

            <InfoRows rows={[
              { label: "Position size", value: usd(size) },
              { label: "Fee", value: feeWaived ? "Waived (smaller side)" : usd(fee, 2) },
              { label: "Funding / yr", value: `${carryYr >= 0 ? "+" : "−"}${usd(Math.abs(carryYr), 2)}`, tone: carryYr >= 0 ? "up" : "down" },
            ]} />

            {!s ? <ConnectWallet block /> :
              <Cta busy={busy} onClick={submit} disabled={m.paused || !s.usdcAta || insufficient || !bal.isSuccess || coll < 1}>
                {m.paused ? "Feed paused" : insufficient ? "Insufficient USDC" : !bal.isSuccess ? "Loading balance…" : coll < 1 ? "Enter an amount" : `${isLong ? "Go long" : "Go short"} ${city}`}
              </Cta>}
            <Notice msg={msg} />
          </>
        )}
      </div>
    </div>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** The connected wallet's long and short positions on this market, with live PnL and rent received. */
export function Positions({ m, city, bare, empty }: { m: LiveMarket; city: string; bare?: boolean; empty?: ReactNode }) {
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
  if (!s || !q.data?.length) return <>{empty ?? null}</>;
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
    <div className={bare ? "" : "rounded-[22px] border border-line bg-surface p-5"}>
      {!bare && <h3 className="font-semibold mb-2">Your positions on {city}</h3>}
      {q.data.map((p) => (
        <div key={String(p.isLong)} className="border-t border-line py-3 first:border-0 text-sm num">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className={`font-semibold ${p.isLong ? "text-up" : "text-down"}`}>{p.isLong ? <><ArrowUpRight size={14} className="inline-block align-[-2px]" aria-hidden /> Long</> : <><ArrowDownRight size={14} className="inline-block align-[-2px]" aria-hidden /> Short</>}</span>
              <span className="ml-2 text-muted">{(p.size / Math.max(1, p.collateral)).toFixed(1)}×</span>
            </div>
            <button className="btn bg-panel-2 text-xs shrink-0" disabled={!!busy} onClick={() => close(p.isLong)}>{busy === (p.isLong ? "long" : "short") ? "Closing…" : "Close"}</button>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            <div><dt className="text-[11px] text-muted">Size</dt><dd className="whitespace-nowrap">{usd(p.size)}</dd></div>
            <div><dt className="text-[11px] text-muted">Entry</dt><dd className="whitespace-nowrap">{usd(p.entry)}</dd></div>
            <div><dt className="text-[11px] text-muted">PnL</dt><dd className={`whitespace-nowrap ${p.upnl >= 0 ? "text-up" : "text-down"}`}>{usd(p.upnl, 2)}</dd></div>
            <div><dt className="text-[11px] text-muted">Rent</dt><dd className={`relative whitespace-nowrap ${p.rent >= 0 ? "text-gold" : "text-down"}`}>{p.rent > 0 && <span className="coin absolute -top-2 -left-1" aria-hidden>🪙</span>}{usd(p.rent, 4)}</dd></div>
          </dl>
        </div>
      ))}
      {err && <p className="text-down text-sm">{err}</p>}
    </div>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */
