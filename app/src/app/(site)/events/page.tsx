"use client";
import { useEffect, useMemo, useState } from "react";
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
  const [page, setPage] = useState(1);
  const [legs, setLegs] = useState<Record<string, boolean>>({});
  const [stake, setStake] = useState(5);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const tick = () => setNow(Date.now() / 1000);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const cityOfFeed = useMemo(() => {
    const byTile = new Map((tiles.data?.tiles ?? []).map((t) => [t.id, t]));
    const m = new Map<string, string>();
    for (const t of byTile.values()) m.set(pda.feed(t.id).toBase58(), cityName(t));
    for (const f of Object.values(chain.data?.feeds ?? {})) { const t = byTile.get(f.tile); m.set(f.feed, t ? cityName(t) : f.tile); }
    return m;
  }, [tiles.data, chain.data]);

  const unitOfFeed = useMemo(() => {
    const units = new Map<string, string>();
    for (const t of tiles.data?.tiles ?? []) units.set(pda.feed(t.id).toBase58(), t.unit);
    for (const f of Object.values(chain.data?.feeds ?? {})) {
      const tile = tiles.data?.tiles.find((t) => t.id === f.tile);
      if (tile) units.set(f.feed, tile.unit);
    }
    return units;
  }, [tiles.data, chain.data]);

  const all = pm.data ?? [];
  const list = all.filter((m) => (show === "open" ? !m.resolved : m.resolved))
    .filter((m) => (cityOfFeed.get(m.feed) ?? "").toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.volume - a.volume || a.feed.localeCompare(b.feed));
  const pageSize = 24;
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize));
  const visible = list.slice((page - 1) * pageSize, page * pageSize);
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

  const open = all.filter((m) => !m.resolved);
  const resolved = all.filter((m) => m.resolved);
  return (
    <div className="space-y-6">
      <header className="rise grid lg:grid-cols-[1.3fr_.7fr] gap-6 items-end">
        <div>
        <div className="eyebrow mb-3">The monthly housing tape · Solana</div>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.02]">Every print is a <span className="text-up">market.</span></h1>
        <p className="text-muted mt-2 max-w-3xl">Each city gets two markets per data release: &quot;up at all?&quot; and &quot;up ≥ 0.3%?&quot;. Prices come from Paradigm&apos;s pm-AMM, whose liquidity
          shrinks toward the release so prices settle as the number nears. Trading closes the moment the print is published, and markets resolve on that month&apos;s on-chain value.</p>
        </div>
        <div className="card p-4 grid grid-cols-2 gap-3">
          <div><div className="eyebrow">Coverage</div><div className="text-2xl font-bold num mt-1">{(tiles.data?.tiles ?? []).filter((t) => t.kind === "home").length} cities</div><div className="text-xs text-muted">mapped by oracle feed</div></div>
          <div><div className="eyebrow">Market lifecycle</div><div className="text-sm font-bold mt-2">Open → resolve → redeem</div><div className="text-xs text-muted">on-chain per print</div></div>
        </div>
      </header>
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Unresolved markets" value={String(open.length)} sub="includes expired markets awaiting oracle action" />
        <Stat label="Resolved" value={String(resolved.length)} sub={`${resolved.filter((m) => m.outcomeYes).length} YES · ${resolved.filter((m) => !m.outcomeYes).length} NO`} />
        <Stat label="Volume" value={usd(all.reduce((x, m) => x + m.volume, 0))} />
        <Stat label="Avg chance of a rise" value={open.length ? `${Math.round((open.filter((m) => m.strikeBps === 0).reduce((x, m) => x + m.pYes, 0) / Math.max(1, open.filter((m) => m.strikeBps === 0).length)) * 100)}%` : "–"} sub="crowd forecast, next print" />
      </section>

      <div className="grid lg:grid-cols-[1fr_340px] gap-5">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search every city or market…" className="bg-bg border border-line rounded-lg px-3 py-2 text-sm w-64" aria-label="Filter markets" />
            {(["open", "resolved"] as const).map((k) => <button key={k} onClick={() => { setShow(k); setPage(1); }} className={`px-3 py-1.5 rounded-lg text-sm ${show === k ? "bg-panel-2 font-semibold" : "text-muted"}`}>{k === "open" ? `Unresolved · ${open.length}` : `Resolved · ${resolved.length}`}</button>)}
            <span className="text-xs text-muted ml-auto">Showing {list.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, list.length)} of {list.length} markets</span>
          </div>
          {pm.isError && <p className="text-down text-sm">Can&apos;t reach the chain. Is the validator running?</p>}
          {list.length === 0 && <div className="card p-8 text-center"><div className="font-bold">No markets in this view yet</div><p className="text-sm text-muted mt-1">{pm.isError ? "Connect to the configured Solana RPC to load market accounts." : "Try another city or switch between open and resolved markets."}</p></div>}
          <div className="grid md:grid-cols-2 gap-3">
            {visible.map((m) => (
              <div key={m.key} className="space-y-1">
                <PmCard m={m} city={cityOfFeed.get(m.feed) ?? "this city"} unit={unitOfFeed.get(m.feed) ?? "USD"} />
                {show === "open" && (
                  <div className="flex gap-1 text-xs">
                    <span className="text-muted">Parlay leg:</span>
                    <button disabled={m.expiryTs <= now} onClick={() => pick(m, true)} className={`chip disabled:opacity-40 ${legs[m.key] === true ? "text-up border-up" : ""}`}>+ YES</button>
                    <button disabled={m.expiryTs <= now} onClick={() => pick(m, false)} className={`chip disabled:opacity-40 ${legs[m.key] === false ? "text-down border-down" : ""}`}>+ NO</button>
                  </div>
                )}
              </div>
            ))}
          </div>
          {list.length > pageSize && <div className="flex items-center justify-between card p-3">
            <button className="btn bg-panel-2" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
            <span className="text-sm text-muted">Page <b className="text-text">{page}</b> of {pageCount} · all matching markets are included</span>
            <button className="btn bg-panel-2" disabled={page >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>Next</button>
          </div>}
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
