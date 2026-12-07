"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Buffer, humanError, pda, PROGRAM_IDS, PublicKey } from "@/chain";
import { cityName, useChain, useTiles, usd, type Tile } from "@/lib/data";
import { SYS, TOKEN, useRefresh, useSigner } from "@/lib/wallet";
import { Stat } from "@/components/ui";

export default function ShieldPage() {
  const signer = useSigner();
  const tiles = useTiles();
  const chain = useChain();
  const refresh = useRefresh();
  const [tileId, setTileId] = useState("AUSTIN-HOME");
  const [ratio, setRatio] = useState(50);
  const [leverage, setLeverage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const homes = (tiles.data?.tiles ?? []).filter((t) => t.kind === "home" && t.yield_bps != null);
  const tile = homes.find((t) => t.id === tileId);
  const live = chain.data?.live[tileId];
  const proofs = useQuery({
    queryKey: ["shield", signer?.owner.toBase58()], enabled: !!signer,
    queryFn: async () => signer!.p.shield.account.ownerProof.all() as any[],
  });
  const proof = proofs.data?.find(({ account }) => account.owner.toBase58() === signer?.owner.toBase58() && account.feed.toBase58() === pda.feed(tileId).toBase58());
  const mid = proof ? (Number(proof.account.lo) + Number(proof.account.hi)) / 2 / 1e6 : tile?.level ?? 0;
  const notional = mid * ratio / 100;
  const collateral = notional / leverage;

  const openHedge = async () => {
    if (!signer || !proof || !tile || !signer.usdcAta) return;
    setBusy(true); setNotice("");
    try {
      const feed = pda.feed(tile.id);
      const market = pda.market(feed);
      const [stats] = PublicKey.findProgramAddressSync([Buffer.from("feed_stats"), feed.toBuffer()], PROGRAM_IDS.shield);
      await signer.p.shield.methods.openShield(ratio * 100, leverage).accountsPartial({
        owner: signer.owner, proof: proof.publicKey, stats, feed, market, vault: pda.vault(market),
        position: pda.pos(market, signer.owner, false), ownerUsdc: signer.usdcAta,
        perpsProgram: PROGRAM_IDS.perps, tokenProgram: TOKEN, systemProgram: SYS,
      }).rpc();
      setNotice("Shield hedge opened on-chain."); refresh();
    } catch (error) { setNotice(humanError(error)); }
    finally { setBusy(false); }
  };

  return <div className="space-y-8">
    <header className="grid lg:grid-cols-[1.2fr_.8fr] gap-6 items-end">
      <div><div className="eyebrow mb-3">Owner Shield · housing risk desk</div><h1 className="text-4xl sm:text-6xl font-extrabold tracking-[-.05em] leading-[.98]">Keep the home.<br/><span className="text-up">Hedge the index.</span></h1>
        <p className="text-muted mt-4 max-w-xl">Choose a city feed, review the verified value range, and size a short against your property exposure. The hedge is routed through that city’s perp market.</p></div>
      <div className="surface-dark rounded-2xl p-5 grid grid-cols-2 gap-3"><Stat label="Eligible perp tiles" value={String(homes.length)} sub="home feeds with rent yield"/><Stat label="Hedge direction" value="Short" sub="one feed · one perp market"/><Stat label="Proof account" value={proof ? "Found" : "Required"} sub={proof ? "for selected city" : "attestor registration needed"}/><Stat label="Network" value={live ? "Feed online" : "Reading"} sub={live?.paused ? "oracle paused" : "perp on configured cluster"}/></div>
    </header>

    <div className="grid lg:grid-cols-[1fr_.72fr] gap-5 items-start">
      <section className="card p-5 sm:p-7 space-y-5">
        <div><div className="eyebrow">Hedge planner</div><h2 className="section-title mt-1">Map the exposure to a market</h2><p className="text-sm text-muted mt-2">Estimate with the property proof range and current index before submitting.</p></div>
        <label className="block text-sm font-semibold">Property market<select value={tileId} onChange={(e) => setTileId(e.target.value)} className="mt-1 w-full bg-bg border border-line rounded-lg px-3 py-3">{homes.map((t) => <option key={t.id} value={t.id}>{cityName(t)} · {t.id}</option>)}</select></label>
        <div className="grid sm:grid-cols-2 gap-3"><div className="rounded-xl bg-panel-2/70 p-4"><div className="text-xs text-muted">Oracle index value</div><div className="text-2xl font-bold num mt-1">{tile ? usd(live?.index ?? tile.level) : "—"}</div><div className="text-xs text-muted mt-1">{live ? `round ${live.round} · ${live.paused ? "paused" : "active"}` : "indexer snapshot · chain feed loading"}</div></div><div className="rounded-xl bg-panel-2/70 p-4"><div className="text-xs text-muted">Attested value range</div><div className="text-2xl font-bold num mt-1">{proof ? `${usd(Number(proof.account.lo) / 1e6)} – ${usd(Number(proof.account.hi) / 1e6)}` : "No proof on this wallet"}</div><div className="text-xs text-muted mt-1">{proof ? "property range stored on-chain" : "select a registered owner feed"}</div></div></div>
        <label className="block text-sm font-semibold">Hedge ratio <span className="num text-up">{ratio}%</span><input type="range" min={10} max={100} step={5} value={ratio} onChange={(e) => setRatio(Number(e.target.value))} className="block w-full accent-[#337b5c] mt-3"/><span className="text-xs text-muted">Share of the verified midpoint covered by the short</span></label>
        <label className="block text-sm font-semibold">Leverage<select value={leverage} onChange={(e) => setLeverage(Number(e.target.value))} className="mt-1 block bg-bg border border-line rounded-lg px-3 py-2"><option value={1}>1× · conservative</option><option value={2}>2×</option><option value={3}>3×</option><option value={5}>5× · maximum</option></select></label>
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-4"><div><div className="text-xs text-muted">Short notional</div><div className="text-xl font-bold num">{usd(notional)}</div></div><div><div className="text-xs text-muted">Estimated collateral</div><div className="text-xl font-bold num">{usd(collateral)}</div></div></div>
        <button className="btn bg-[#173c2b] text-white w-full" disabled={!signer || !proof || !live || live.paused || busy} onClick={openHedge}>{busy ? "Confirm in wallet…" : !signer ? "Connect wallet to continue" : !proof ? "Owner proof required" : live?.paused ? "Feed paused" : "Open owner hedge"}</button>
        {notice && <p className="text-sm text-muted">{notice}</p>}
      </section>

      <aside className="space-y-5">
        <section className="card p-5"><div className="eyebrow">How the workflow works</div><div className="mt-4 space-y-4">{[["01", "Verify ownership", "An attestor registers your private property commitment and public value bounds."], ["02", "Choose coverage", "Set the share of exposure to hedge and review the collateral requirement."], ["03", "Track the basis", "The short follows the on-chain city index; compare it with your actual property value."]].map(([n, h, p]) => <div key={n} className="flex gap-3"><span className="num text-up">{n}</span><div><h3 className="font-bold">{h}</h3><p className="text-sm text-muted">{p}</p></div></div>)}</div></section>
        <section className="surface-dark rounded-2xl p-5"><div className="eyebrow text-white/70">Implementation status</div><h2 className="text-xl font-bold mt-1">Proofs and privacy</h2><p className="text-sm text-muted mt-2">The current on-chain Shield contract checks an authorized attestor and stores a commitment with a value range. It does not yet verify a Groth16 or other zero-knowledge proof on-chain. The interface labels this as an attested proof.</p><Link className="inline-flex mt-4 text-sm underline underline-offset-4" href="/council">Inspect oracle and evidence →</Link></section>
        <div className="text-xs text-muted px-1">Hedge sizing is an estimate, not a guarantee of matching property value, liquidity, or loss. Perp markets can liquidate leveraged positions.</div>
      </aside>
    </div>

    <section><div className="flex items-end justify-between mb-3"><div><div className="eyebrow">Coverage universe</div><h2 className="section-title mt-1">Every housing perp can be a hedge</h2></div><Link href="/perps" className="text-sm text-up">Open full perp table →</Link></div><div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">{homes.slice(0, 8).map((t: Tile) => <Link key={t.id} href={`/tile/${encodeURIComponent(t.id)}`} className="card p-4 hover:border-accent"><div className="flex justify-between"><span className="font-semibold">{cityName(t)}</span><span className="chip">{t.id}</span></div><div className="flex justify-between mt-3 text-sm num"><span className="text-muted">Index</span><span>{usd(chain.data?.live[t.id]?.index ?? t.level)}</span></div><div className="flex justify-between mt-1 text-sm num"><span className="text-muted">Rent yield</span><span className="text-up">{((t.yield_bps ?? 0) / 100).toFixed(2)}%</span></div></Link>)}</div><p className="text-xs text-muted mt-3">Showing 8 featured tiles; the complete {homes.length}-perp universe is available in the linked table.</p></section>
  </div>;
}
