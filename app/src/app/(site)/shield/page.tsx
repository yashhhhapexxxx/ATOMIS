"use client";
import { CaretRight, Check } from "@phosphor-icons/react";
// /shield: Owner Shield. A homeowner gets an attested value range on-chain, then shorts their city's perp
// sized to that range in one transaction (blocks_shield.open_shield → blocks_perps.open_position).
// Portfolio-dashboard look. The attestation step uses the dev attestor route (/api/shield/attest) on localnet/devnet.
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Transaction } from "@solana/web3.js";
import { Buffer, connection, fx, humanError, num, pda, PROGRAM_IDS, programs, PublicKey, withTimeout } from "@/chain";
import { cityName, useChain, useTiles, usd, type Tile } from "@/lib/data";
import { commitmentOf, newSalt, shieldPda } from "@/lib/shield";
import { SYS, TOKEN, useRefresh, useSigner, useUsdcBalance } from "@/lib/wallet";
import MarketIcon from "@/components/MarketIcon";
import { AssetCell, BigStats, Cta, ListCard, Notice, PageHead, RowArrow, SplitLayout, rowCls } from "@/components/kit";
import { poll } from "@/lib/poll";

const ConnectWallet = dynamic(() => import("@/components/ConnectWallet"), { ssr: false });

const BANDS = [{ k: 10, l: "±10%" }, { k: 20, l: "±20%" }, { k: 33, l: "±33%" }]; // program: hi ≤ 2 × lo
const PINNED = ["MIAMI-HOME", "SF-HOME", "NYC-HOME"];
const short = (t: Tile) => cityName(t).replace(/,.*$/, "");

/* eslint-disable @typescript-eslint/no-explicit-any */
function useShieldState(owner?: PublicKey) {
  return useQuery({
    queryKey: ["wallet", "shield", owner?.toBase58()],
    refetchInterval: poll(20_000),
    queryFn: async () => {
      const p = programs().shield;
      const [proofs, stats] = await Promise.all([
        owner ? (p.account.ownerProof.all([{ memcmp: { offset: 8, bytes: owner.toBase58() } }]) as Promise<any[]>) : Promise.resolve([]),
        (p.account.feedStats.all() as Promise<any[]>).catch(() => []),
      ]);
      return {
        proofs: new Map(proofs.map(({ publicKey, account: a }) => [a.feed.toBase58(), {
          key: publicKey as PublicKey, lo: fx(a.lo), hi: fx(a.hi), notional: fx(a.shieldNotional), created: num(a.createdAt),
        }])),
        stats: stats.reduce((x, { account: a }) => ({ owners: x.owners + num(a.provenOwners), shields: x.shields + num(a.shieldsOpened), points: x.points + num(a.dataPoints) }), { owners: 0, shields: 0, points: 0 }),
      };
    },
  });
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** The attest route explained why it refused (e.g. config missing). Shown as-is, not reworded. */
class ServerRefusal extends Error {}

export default function ShieldPage() {
  const s = useSigner();
  const tiles = useTiles();
  const chain = useChain();
  const bal = useUsdcBalance();
  const refresh = useRefresh();
  const st = useShieldState(s?.owner);

  const homes = useMemo(() => {
    const all = (tiles.data?.tiles ?? []).filter((t) => t.kind === "home" && t.yield_bps != null && chain.data?.live[t.id]);
    const pin = (id: string) => { const i = PINNED.indexOf(id); return i < 0 ? 99 : i; };
    return all.sort((a, b) => pin(a.id) - pin(b.id) || (a.size_rank ?? 999) - (b.size_rank ?? 999));
  }, [tiles.data, chain.data]);
  const [tileId, setTileId] = useState("MIAMI-HOME");
  const [q, setQ] = useState("");
  const t = homes.find((x) => x.id === tileId) ?? homes[0];
  const live = t ? chain.data?.live[t.id] : undefined;
  const feed = t ? pda.feed(t.id) : null;
  const proof = feed ? st.data?.proofs.get(feed.toBase58()) : undefined;

  // step 1 inputs (private; never leave the browser except as a hash)
  const [value, setValue] = useState(0);
  const [band, setBand] = useState(20);
  const [address, setAddress] = useState("");
  useEffect(() => { if (t) setValue(Math.round((live?.index ?? t.level) / 1000) * 1000); }, [t?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const lo = Math.round(value / (1 + band / 100));
  const hi = Math.min(lo * 2, Math.round(value * (1 + band / 100)));

  // step 2 inputs
  const [ratio, setRatio] = useState(50);
  const maxLev = Math.max(1, Math.min(5, live?.maxLev ?? 1));
  const [lev, setLev] = useState(1);
  useEffect(() => { if (lev > maxLev) setLev(maxLev); }, [maxLev, lev]);
  const mid = proof ? (proof.lo + proof.hi) / 2 : (lo + hi) / 2;
  const notional = (mid * ratio) / 100;
  const collateral = notional / lev;
  const carry = live ? -live.longApr * notional : 0; // shorts receive what longs pay
  const step = !proof ? 1 : proof.notional > 0 ? 3 : 2;

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const attest = async () => {
    if (!s || !t || !address.trim() || value <= 0) return;
    setBusy(true); setMsg(null);
    try {
      const salt = newSalt();
      const commitment = await commitmentOf(address, value, salt);
      const r = await fetch("/api/shield/attest", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ owner: s.owner.toBase58(), tile: t.id, lo, hi, commitment, kind: 0 }) });
      const j = await r.json();
      if (!r.ok) throw new ServerRefusal(j.error ?? "The attestor refused this request.");
      const tx = Transaction.from(Buffer.from(j.tx, "base64"));
      const signed = await s.wallet.signTransaction(tx);
      const sig = await connection.sendRawTransaction(signed.serialize());
      await connection.confirmTransaction(sig, "confirmed");
      // keep the opening of the commitment locally so the owner can prove it later
      localStorage.setItem(`shield:${s.owner.toBase58()}:${t.id}`, JSON.stringify({ address: address.trim(), value, salt, lo, hi, sig }));
      setMsg({ ok: true, text: `Attested ${usd(lo)} – ${usd(hi)} on-chain. Your address stays in this browser.` });
      refresh(); st.refetch();
    } catch (e) { setMsg({ ok: false, text: e instanceof ServerRefusal ? e.message : humanError(e) }); } finally { setBusy(false); }
  };

  const open = async () => {
    if (!s?.usdcAta || !t || !feed || !proof) return;
    setBusy(true); setMsg(null);
    try {
      const market = pda.market(feed);
      await withTimeout(s.p.shield.methods.openShield(ratio * 100, lev).accountsPartial({
        owner: s.owner, proof: proof.key, stats: shieldPda.stats(feed), feed, market, vault: pda.vault(market),
        position: pda.pos(market, s.owner, false), ownerUsdc: s.usdcAta,
        perpsProgram: PROGRAM_IDS.perps, tokenProgram: TOKEN, systemProgram: SYS,
      }).rpc());
      setMsg({ ok: true, text: `Shield open: short ${usd(notional)} of ${short(t)} at ${lev}×.` });
      refresh(); st.refetch();
    } catch (e) { setMsg({ ok: false, text: humanError(e) }); } finally { setBusy(false); }
  };

  const list = homes.filter((x) => !q || `${x.name} ${x.id}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="pf pf-wide">
      <PageHead eyebrow="Owner Shield · hedge your home" title="Keep the home. Hedge the city."
        sub="Hedge the home you live in. A falling market pays you." />

      <BigStats items={[
        { label: "Eligible cities", value: homes.length },
        { label: "Proven owners", value: st.data?.stats.owners ?? null },
        { label: "Shields opened", value: st.data?.stats.shields ?? null },
        { label: "Owner data points", value: st.data?.stats.points ?? null },
      ]} />

      <SplitLayout
        list={<div className="space-y-4">
          <ListCard minWidth={720}
            toolbar={<><span className="pf-title">Pick your city</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find your city" aria-label="Find your city" className="ml-auto w-56" /></>}
            cols={[{ label: "City" }, { label: "Index", align: "right" }, { label: "1Y", align: "right" }, { label: "Rent yield", align: "right" }, { label: "Max boost", align: "right" }, { label: "Your proof" }, { label: "" }]}>
            {list.map((x) => {
              const lv = chain.data?.live[x.id];
              const pf = st.data?.proofs.get(pda.feed(x.id).toBase58());
              const active = x.id === t?.id;
              return (
                <tr key={x.id} className={rowCls(active)} onClick={() => { setTileId(x.id); setMsg(null); }}>
                  <td className="px-5 py-4"><AssetCell t={x} title={short(x)} sub={x.id} /></td>
                  <td className="px-5 py-4 text-right num">{usd(lv?.index ?? x.level)}</td>
                  <td className={`px-5 py-4 text-right num ${(x.yoy_pct ?? 0) >= 0 ? "text-up" : "text-down"}`}>{x.yoy_pct != null ? `${x.yoy_pct > 0 ? "+" : ""}${x.yoy_pct.toFixed(1)}%` : "–"}</td>
                  <td className="px-5 py-4 text-right num text-accent">{((x.yield_bps ?? 0) / 100).toFixed(2)}%</td>
                  <td className="px-5 py-4 text-right num">{Math.min(5, lv?.maxLev ?? 1)}×</td>
                  <td className="px-5 py-4 text-sm">{pf ? <span className={`pf-pill ${pf.notional ? "is-up" : ""}`}>{pf.notional ? "Shielded" : "Attested"}</span> : <span className="text-muted">–</span>}</td>
                  <td className="px-5 py-4 text-right"><RowArrow active={active} onClick={() => { setTileId(x.id); setMsg(null); }} label={`Select ${short(x)}`} /></td>
                </tr>
              );
            })}
            {list.length === 0 && <tr><td colSpan={7} className="px-5 py-12 text-center text-muted">{chain.isError ? "Could not read the cities from the chain. Refresh to try again." : tiles.isLoading || chain.isLoading ? "Loading…" : "No cities are live on this network yet."}</td></tr>}
          </ListCard>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="pf-card pf-pad">
              <h2 className="pf-title">Why it works</h2>
              <ul className="mt-3 space-y-3 text-sm leading-relaxed text-muted [&_b]:font-medium [&_b]:text-[var(--text)]">
                <li><b>Your home falls with its city.</b> The perp tracks the city index, so the short gains when local prices drop.</li>
                <li><b>Shorts earn rent too.</b> When longs pay funding, the short side receives it. That is the carry figure.</li>
                <li><b>Range, not address.</b> Only a value range and a hash go on-chain. The address and salt stay in this browser.</li>
              </ul>
            </div>
            <div className="pf-card pf-pad">
              <h2 className="pf-title">Basis risk</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">The hedge tracks the city, not your exact house.</p>
            </div>
            <div className="pf-card pf-pad">
              <h2 className="pf-title">Attestation on this network</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">Demo signer: ownership is not checked on this network.</p>
            </div>
          </div>
        </div>}
        side={
          <div className="space-y-3">
            {/* step bar */}
            <ol className="pf-card flex items-center gap-2 px-4 py-3 text-sm">
              {["Attest", "Size", "Open"].map((l, i) => (
                <li key={l} className="flex items-center gap-2">
                  <span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${step > i + 1 ? "bg-[var(--up)] text-[var(--bg)]" : step === i + 1 ? "bg-[var(--text)] text-[var(--bg)]" : "text-muted shadow-[inset_0_0_0_1px_var(--line)]"}`}>{step > i + 1 ? <Check size={14} weight="bold" aria-hidden /> : i + 1}</span>
                  <span className={step === i + 1 ? "font-medium" : "text-muted"}>{l}</span>
                  {i < 2 && <CaretRight size={12} className="text-muted" aria-hidden />}
                </li>
              ))}
            </ol>
            {t && (
              <div className="pf-card p-5">
                <div className="flex items-center gap-3">
                  <MarketIcon t={t} size={40} />
                  <div className="min-w-0"><div className="font-mono text-[11px] text-[var(--text-3)]">{t.id}</div><div className="text-[17px] font-medium">{cityName(t)}</div></div>
                  <div className="ml-auto text-right"><div className="num text-2xl tracking-[-0.02em]">{usd(live?.index ?? t.level)}</div>
                    <div className="text-xs text-muted num">max {maxLev}×{live?.paused ? " · feed paused" : ""}</div></div>
                </div>
              </div>
            )}
          <Step n={1} title="Attest your home's value" done={!!proof} active={step === 1}>
            {proof ? (
              <p className="text-sm">On-chain range <b className="num">{usd(proof.lo)} – {usd(proof.hi)}</b>, attested {new Date(proof.created * 1000).toLocaleDateString()}. One proof per wallet per city.</p>
            ) : (
              <div className="space-y-3">
                <label className="block text-sm font-medium">Property address <span className="font-normal text-muted">(hashed in your browser, never sent)</span>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="123 Ocean Dr, Miami FL" className="sh-input mt-1" />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm font-medium">Your estimate of its value
                    <div className="sh-input mt-1 flex items-center"><span className="text-muted">$</span>
                      <input type="number" min={0} step={1000} value={value || ""} onChange={(e) => setValue(Number(e.target.value))} className="num w-full bg-transparent px-1 outline-none" /></div>
                  </label>
                  <div className="text-sm font-medium">Range width
                    <div className="sh-seg mt-1">
                      {BANDS.map((b) => <button key={b.k} onClick={() => setBand(b.k)} className={band === b.k ? "is-on" : ""}>{b.l}</button>)}
                    </div>
                  </div>
                </div>
                <p className="text-sm text-muted">Public on-chain: <b className="num text-text">{usd(lo)} – {usd(hi)}</b> and a hash. A wider range reveals less.</p>
                {!s ? <ConnectWallet /> :
                  <Cta busy={busy} onClick={attest} disabled={!address.trim() || value <= 0}>Get attested</Cta>}
              </div>
            )}
          </Step>

          <Step n={2} title="Size the hedge" done={step === 3} active={step === 2}>
            <div className="space-y-4">
              <label className="block text-sm font-medium">Hedge <span className="num" style={{ color: "var(--brass-text)" }}>{ratio}%</span> of the midpoint
                <input type="range" min={10} max={100} step={5} value={ratio} onChange={(e) => setRatio(Number(e.target.value))} className="mt-2 block w-full accent-[var(--brass)]" />
              </label>
              <div className="text-sm font-medium">Leverage
                <div className="sh-seg mt-1">
                  {[1, 2, 3, 5].map((l) => <button key={l} disabled={l > maxLev} onClick={() => setLev(l)} className={lev === l ? "is-on" : ""}>{l}×</button>)}
                </div>
                {maxLev < 5 && <p className="mt-1 text-xs font-normal text-muted">This market allows up to {maxLev}× until it has more price history.</p>}
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div className="pf-mini"><dt className="text-xs text-muted">Short size</dt><dd className="num pf-mini-v">{usd(notional)}</dd></div>
                <div className="pf-mini"><dt className="text-xs text-muted">Collateral</dt><dd className="num pf-mini-v">{usd(collateral)}</dd></div>
                <div className="pf-mini"><dt className="text-xs text-muted">If {t ? short(t) : "city"} −10%</dt><dd className="num pf-mini-v text-up">+{usd(notional * 0.1)}</dd></div>
                <div className="pf-mini"><dt className="text-xs text-muted">Carry / yr ≈</dt><dd className={`num pf-mini-v ${carry >= 0 ? "text-up" : "text-down"}`}>{carry >= 0 ? "+" : "−"}{usd(Math.abs(carry))}</dd></div>
              </dl>
            </div>
          </Step>

          <Step n={3} title="Open the Shield" done={false} active={step >= 2}>
            {proof?.notional ? <p className="mb-3 text-sm">Active Shield: short <b className="num">{usd(proof.notional)}</b>. See it in <Link href="/portfolio" className="text-[var(--brass-text)] underline">Portfolio</Link>.</p> : null}
            <Cta busy={busy} onClick={open} disabled={!s || !proof || !live || live.paused || (bal.data ?? 0) < collateral}>
              {!s ? "Connect a wallet" : !proof ? "Attest first" : live?.paused ? "Feed paused" : (bal.data ?? 0) < collateral ? `Need ${usd(collateral)} USDC` : `Short ${usd(notional)} of ${t ? short(t) : ""}`}
            </Cta>
          </Step>

            <Notice msg={msg} />
          </div>
        }
      />
    </div>
  );
}

function Step({ n, title, done, active, children }: { n: number; title: string; done: boolean; active: boolean; children: React.ReactNode }) {
  return (
    <div className={`pf-card p-5 transition ${active ? "shadow-[inset_0_0_0_1.5px_var(--text)]" : done ? "" : "opacity-60"}`}>
      <div className="mb-4 flex items-center gap-3">
        <span className={`grid h-7 w-7 place-items-center rounded-full text-sm ${done ? "bg-[var(--up)] text-[var(--bg)]" : active ? "bg-[var(--text)] text-[var(--bg)]" : "text-muted shadow-[inset_0_0_0_1px_var(--line)]"}`}>{done ? <Check size={14} weight="bold" aria-hidden /> : n}</span>
        <h2 className="pf-title">{title}</h2>
      </div>
      {children}
    </div>
  );
}
