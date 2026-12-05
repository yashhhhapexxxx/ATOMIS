"use client";
import { useMemo, useState } from "react";
import { BN, humanError, pda, PublicKey } from "@/chain";
import { cityName, useChain, useTiles, usd } from "@/lib/data";
import { usePmMarkets, type PmView } from "@/lib/pm";
import PmCard from "@/components/PmCard";
import { Stat } from "@/components/ui";
import { cuIx, SYS, TOKEN, useRefresh, useSigner } from "@/lib/wallet";

const EDGE = 0.03, MAX_MULT = 25, MIN_LEG_P = 0.05;

export default function Events() {
  const tiles = useTiles();
  const chain = useChain();
  const pm = usePmMarkets();
  const s = useSigner();
  const refresh = useRefresh();
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"open" | "resolved">("open");
  const [legs, setLegs] = useState<Record<string, boolean>>({});
  const [stake, setStake] = useState(5);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const cityOfFeed = useMemo(() => {
    const byTile = new Map((tiles.data?.tiles ?? []).map((t) => [t.id, t]));
    const m = new Map<string, string>();
    for (const f of Object.values(chain.data?.feeds ?? {})) { const t = byTile.get(f.tile); m.set(f.feed, t ? cityName(t) : f.tile); }
    return m;
  }, [tiles.data, chain.data]);

  const all = pm.data ?? [];
  const now = Date.now() / 1000;
  const list = all.filter((m) => (show === "open" ? !m.resolved && m.expiryTs > now : m.resolved))
    .filter((m) => (cityOfFeed.get(m.feed) ?? "").toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.volume - a.volume || a.feed.localeCompare(b.feed));
  const picked = all.filter((m) => m.key in legs);
  const sameCity = new Set(picked.map((m) => m.feed)).size !== picked.length;
  const odds = picked.reduce((o, m) => o / Math.max(MIN_LEG_P, legs[m.key] ? m.pYes : 1 - m.pYes), 1);
  const payout = Math.min(stake * odds * (1 - EDGE), stake * MAX_MULT);

  const pick = (m: PmView, yes: boolean) => setLegs((l) => {
    const n = { ...l };
    if (n[m.key] === yes) delete n[m.key]; else if (Object.keys(n).length < 4 || m.key in n) n[m.key] = yes;
    return n;
  });

  const createParlay = async () => {
    if (!s?.usdcAta || !s.mint) return;
    setBusy(true); setMsg(null);
    try {
      const nonce = Date.now();
      const pool = pda.parlayPool(s.mint);
      await s.p.predict.methods.createParlay(new BN(nonce), picked.map((m) => legs[m.key]), new BN(Math.round(stake * 1e6))).accountsPartial({
        owner: s.owner, pool, vault: pda.parlayVault(pool), parlay: pda.parlay(s.owner, nonce), userUsdc: s.usdcAta, tokenProgram: TOKEN, systemProgram: SYS,
      }).remainingAccounts(picked.map((m) => ({ pubkey: new PublicKey(m.key), isSigner: false, isWritable: false })))
        .preInstructions([cuIx()]).rpc();
      setMsg({ ok: true, text: `Parlay placed: ${picked.length} legs, ${usd(stake)} to win ${usd(payout, 2)}` });
      setLegs({}); refresh();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(false); }
  };

  const open = all.filter((m) => !m.resolved && m.expiryTs > now);
  const resolved = all.filter((m) => m.resolved);
  return (
    <div className="space-y-6">
      <header className="rise">
        <h1 className="text-3xl font-extrabold tracking-tight">Bet on every monthly print</h1>
        <p className="text-muted mt-2 max-w-3xl">Each city gets two markets per data release: &quot;up at all?&quot; and &quot;up ≥ 0.3%?&quot;. Prices come from Paradigm&apos;s pm-AMM, whose liquidity
          shrinks toward the release so prices settle as the number nears. Trading closes the moment the print is published, and markets resolve on that month&apos;s on-chain value.</p>
      </header>
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Open markets" value={String(open.length)} />
        <Stat label="Resolved" value={String(resolved.length)} sub={`${resolved.filter((m) => m.outcomeYes).length} YES · ${resolved.filter((m) => !m.outcomeYes).length} NO`} />
        <Stat label="Volume" value={usd(all.reduce((x, m) => x + m.volume, 0))} />
        <Stat label="Avg chance of a rise" value={open.length ? `${Math.round((open.filter((m) => m.strikeBps === 0).reduce((x, m) => x + m.pYes, 0) / Math.max(1, open.filter((m) => m.strikeBps === 0).length)) * 100)}%` : "–"} sub="crowd forecast, next print" />
      </section>

      <div className="grid lg:grid-cols-[1fr_340px] gap-5">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by city…" className="bg-bg border border-line rounded-lg px-3 py-2 text-sm w-64" aria-label="Filter markets" />
            {(["open", "resolved"] as const).map((k) => <button key={k} onClick={() => setShow(k)} className={`px-3 py-1.5 rounded-lg text-sm ${show === k ? "bg-panel-2" : "text-muted"}`}>{k}</button>)}
            <span className="text-xs text-muted ml-auto">{list.length} markets</span>
          </div>
          {pm.isError && <p className="text-down text-sm">Can&apos;t reach the chain. Is the validator running?</p>}
          <div className="grid md:grid-cols-2 gap-3">
            {list.slice(0, 60).map((m) => (
              <div key={m.key} className="space-y-1">
                <PmCard m={m} city={cityOfFeed.get(m.feed) ?? "this city"} />
                {show === "open" && (
                  <div className="flex gap-1 text-xs">
                    <span className="text-muted">Parlay leg:</span>
                    <button onClick={() => pick(m, true)} className={`chip ${legs[m.key] === true ? "text-up border-up" : ""}`}>+ YES</button>
                    <button onClick={() => pick(m, false)} className={`chip ${legs[m.key] === false ? "text-down border-down" : ""}`}>+ NO</button>
                  </div>
                )}
              </div>
            ))}
          </div>
          {list.length > 60 && <p className="text-xs text-muted">Showing the 60 busiest of {list.length}. Filter by city to see the rest.</p>}
        </div>

        <aside className="card p-4 h-fit sticky top-20 space-y-3">
          <h2 className="font-bold">Parlay builder</h2>
          <p className="text-xs text-muted">Up to 4 legs, each on a different city (same-city legs are correlated and rejected on chain). House edge 3%, max {MAX_MULT}× stake.</p>
          {picked.length === 0 ? <p className="text-sm text-muted">Add legs from the markets.</p> : (
            <ul className="text-sm space-y-1">{picked.map((m) => (
              <li key={m.key} className="flex justify-between gap-2"><span>{cityOfFeed.get(m.feed)} {m.strikeBps ? `≥${m.strikeBps / 100}%` : "up"}</span>
                <span className={legs[m.key] ? "text-up" : "text-down"}>{legs[m.key] ? "YES" : "NO"} @ {Math.round((legs[m.key] ? m.pYes : 1 - m.pYes) * 100)}%</span></li>))}
            </ul>
          )}
          {sameCity && <p className="text-down text-xs">Two legs on the same city: the program will reject this.</p>}
          <label className="text-sm flex items-center gap-2">Stake <input type="number" min={1} value={stake} onChange={(e) => setStake(Math.max(1, Number(e.target.value)))} className="w-20 bg-bg border border-line rounded-lg px-2 py-1 num" /></label>
          <div className="text-sm num flex justify-between"><span className="text-muted">Pays if all hit</span><span className="text-gold font-bold">{picked.length >= 2 ? usd(payout, 2) : "–"}</span></div>
          <button className="btn w-full bg-gold text-bg" disabled={!s || picked.length < 2 || sameCity || busy} onClick={createParlay}>{busy ? "Confirm in wallet…" : "Place parlay"}</button>
          {msg && <p className={`text-sm ${msg.ok ? "text-up" : "text-down"}`}>{msg.text}</p>}
        </aside>
      </div>
    </div>
  );
}
