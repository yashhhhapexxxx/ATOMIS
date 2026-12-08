"use client";
import { ArrowUpRight } from "@phosphor-icons/react";
// /council (Oracle): where every number comes from. Council members and threshold, the latest prints,
// paused feeds, and per-feed source files with SHA-256 hashes. Gold theme.
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { pda, programs } from "@/chain";
import { cityName, fmtLevel, useChain, useTiles, type Tile } from "@/lib/data";
import { SourceBadge, SRC_LABEL } from "@/components/ui";
import MarketIcon from "@/components/MarketIcon";
import GoldShine from "@/components/GoldShine";
import { AssetCell, BigStats, Chips, ListCard, PageHead, RowArrow, SplitLayout, rowCls } from "@/components/kit";
import SpotlightCard from "@/components/reactbits/SpotlightCard";

const GOLD_GRAD = "linear-gradient(135deg,var(--brass-on-dark) 0%,var(--brass) 55%,var(--brass) 100%)";
const DARK_GOLD = "linear-gradient(150deg,var(--dark) 0%,var(--dark-2) 60%,var(--brass-text) 100%)";
const ago = (ts: number) => { const s = Date.now() / 1000 - ts; return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };
const short = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;

export default function CouncilPage() {
  const tiles = useTiles();
  const chain = useChain();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"all" | "home" | "rent" | "other">("all");
  const [selected, setSelected] = useState<Tile | null>(null);
  const councilQuery = useQuery({
    queryKey: ["oracle", "council"], refetchInterval: 30_000,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: async () => programs().oracle.account.council.fetch(pda.council()) as Promise<any>,
  });
  const council = councilQuery.data;
  const all = tiles.data?.tiles ?? [];
  const feeds = chain.data?.feeds ?? {};
  const tileById = useMemo(() => new Map(all.map((t) => [t.id, t])), [all]);
  const kindOf = (t: Tile) => (t.kind === "home" ? "home" : t.kind === "rent" ? "rent" : "other");
  const rows = all.filter((t) => (kind === "all" || kindOf(t) === kind) && `${t.name} ${t.id}`.toLowerCase().includes(query.toLowerCase()));
  const live = Object.values(feeds);
  const paused = live.filter((f) => f.paused);
  const latest = [...live].filter((f) => f.asOf > 0).sort((a, b) => b.asOf - a.asOf).slice(0, 8);
  const homeTiles = all.filter((t) => t.kind === "home");
  const withThree = homeTiles.filter((t) => (t.oracle?.independent_sources ?? 0) >= 3).length;
  const sel = selected ?? rows[0] ?? null;

  return (
    <div className="space-y-7">
      <PageHead eyebrow="Oracle · council of appraisers" title={<>Every number, <GoldShine>traced to its source.</GoldShine></>}
        sub="Every price from public data, agreed by a council." />

      <BigStats items={[
        { label: "Live feeds", value: chain.isSuccess ? live.length : null },
        { label: "Council threshold", node: council ? <span>{Number(council.threshold)} <span className="text-xl text-muted">of {Number(council.n)}</span></span> : "–" },
        { label: "3-source home feeds", node: <span>{withThree} <span className="text-xl text-muted">/ {homeTiles.length}</span></span> },
        { label: "Paused feeds", value: chain.isSuccess ? paused.length : null },
      ]} />

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,.9fr)]">
        <div className="rounded-[20px] p-5 text-white" style={{ background: DARK_GOLD }}>
          <div className="text-[11px] font-semibold tracking-[1.4px] text-white/60">Latest prints</div>
          {latest.length === 0 ? <p className="mt-4 text-sm text-white/70">{chain.isLoading ? "Reading feeds…" : "No prints read from this cluster yet."}</p> : (
            <ul className="mt-3 divide-y divide-white/10">
              {latest.map((f) => {
                const t = tileById.get(f.tile);
                const prev = f.history.length > 1 ? f.history[f.history.length - 2].value : null;
                const chg = prev ? ((f.value - prev) / prev) * 100 : null;
                return (
                  <li key={f.feed} className="flex items-center gap-3 py-3">
                    {t && <MarketIcon t={t} size={28} />}
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{t ? cityName(t) : f.tile}</span><span className="block text-xs text-white/50">round {f.round} · {ago(f.asOf)}</span></span>
                    <span className="text-right"><span className="num block" style={{ color: "var(--brass-on-dark)" }}>{t ? fmtLevel(t, f.value) : f.value.toFixed(2)}</span>
                      {chg != null && <span className={`num block text-xs ${chg >= 0 ? "text-[var(--up-on-dark)]" : "text-[var(--down-on-dark)]"}`}>{chg >= 0 ? "+" : ""}{chg.toFixed(2)}%</span>}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="space-y-4">
          <SpotlightCard theme="light" spotlightColor="rgba(224,180,92,0.25)" className="rounded-[20px] p-5">
            <div className="text-[11px] font-semibold tracking-[1.4px] text-[var(--brass-text)]">How a print is made</div>
            <ol className="mt-3 space-y-3 text-sm">
              {[["Fetch", "Indexers download Zillow, Realtor.com, FHFA and FRED files and hash each one."],
                ["Commit", "Each council member submits a hash of their value. Nobody can copy another member."],
                ["Reveal", `Members reveal; the median prints once ${council ? Number(council.threshold) : "a threshold of"} agree.`],
                ["Guard", "A move beyond the feed's limit pauses it. Markets resolve on the target round only."]].map(([h, p], i) => (
                <li key={h} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: GOLD_GRAD }}>{i + 1}</span><span><b>{h}.</b> <span className="text-muted">{p}</span></span></li>
              ))}
            </ol>
          </SpotlightCard>
          <div className="rounded-[22px] border border-line bg-surface p-5">
            <div className="flex items-center justify-between"><span className="text-[11px] font-semibold tracking-[1.4px] text-[var(--brass-text)]">Council members</span>{council && <span className="text-xs text-muted">{Number(council.threshold)} of {Number(council.n)} must agree</span>}</div>
            {council ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {council.members.slice(0, Number(council.n)).map((m: any, i: number) => (
                  <div key={m.toBase58()} className="rounded-xl bg-[var(--surface-sunk)] px-3 py-2"><div className="text-[10px] text-muted">Member {i + 1}</div><div className="font-mono text-xs" title={m.toBase58()}>{short(m.toBase58())}</div></div>
                ))}
              </div>
            ) : <p className="mt-3 text-sm text-muted">{councilQuery.isLoading ? "Loading council…" : "The price council is not set up on this network yet. Prices below come from the published data files."}</p>}
          </div>
        </div>
      </section>

      {paused.length > 0 && (
        <section className="rounded-[22px] border border-line bg-surface p-5">
          <div className="text-sm font-semibold">Paused feeds <span className="text-muted font-normal">· trading waits for the next council round</span></div>
          <div className="mt-3 flex flex-wrap gap-2">{paused.map((f) => { const t = tileById.get(f.tile); return <button key={f.feed} onClick={() => t && setSelected(t)} className="rounded-full bg-down/10 px-3 py-1 text-xs font-semibold text-down">{t ? cityName(t) : f.tile}</button>; })}</div>
        </section>
      )}

      <SplitLayout
        list={
          <ListCard minWidth={680}
            toolbar={<>
              <Chips items={[["all", "All"], ["home", "Homes"], ["rent", "Rents"], ["other", "Real-World"]] as const} value={kind} onChange={setKind} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find any feed" aria-label="Find any feed" className="ml-auto w-56 rounded-full border border-line bg-surface px-4 py-2 text-sm" />
              <span className="text-xs text-muted num">{rows.length} feeds</span>
            </>}
            cols={[{ label: "Feed" }, { label: "Value", align: "right" }, { label: "Sources" }, { label: "Round", align: "right" }, { label: "Status", align: "right" }, { label: "" }]}>
            {rows.map((t) => {
              const f = feeds[t.id];
              const active = sel?.id === t.id;
              return (
                <tr key={t.id} onClick={() => setSelected(t)} className={rowCls(active)}>
                  <td className="px-5 py-4"><AssetCell t={t} title={cityName(t)} sub={<span className="font-mono text-[11px]">{t.id}</span>} /></td>
                  <td className="px-5 py-4 text-right num font-semibold">{fmtLevel(t, f?.value ?? t.level)}<div className="text-[11px] font-normal text-muted">{t.as_of}</div></td>
                  <td className="px-5 py-4"><SourceBadge t={t} /></td>
                  <td className="px-5 py-4 text-right num">{f ? f.round : "–"}</td>
                  <td className="px-5 py-4 text-right">{f?.paused ? <span className="rounded-full bg-down/10 px-2 py-1 text-xs font-semibold text-down">Paused</span> : f ? <span className="rounded-full bg-[var(--surface-sunk)] px-2 py-1 text-xs font-semibold text-[var(--brass-text)]">Live</span> : <span className="text-xs text-muted">Offline</span>}</td>
                  <td className="px-5 py-4 text-right"><RowArrow active={active} onClick={() => setSelected(t)} label={`Inspect ${t.id}`} /></td>
                </tr>
              );
            })}
          </ListCard>
        }
        side={
        <div className="rounded-[22px] border border-line bg-surface p-6 shadow-[0_20px_60px_-30px_rgba(232,170,182,0.45)]">
          {sel ? (
            <>
              <div className="flex items-center gap-3"><MarketIcon t={sel} size={36} /><div className="min-w-0"><div className="text-lg font-bold leading-tight">{cityName(sel)}</div><div className="font-mono text-xs text-muted">{sel.id}</div></div></div>
              <div className="my-4 rounded-2xl bg-[var(--surface-sunk)] p-4"><div className="text-xs text-muted">Consensus value</div><div className="num text-2xl font-semibold">{fmtLevel(sel, feeds[sel.id]?.value ?? sel.level)}</div><div className="text-xs text-muted">data period {sel.as_of}{feeds[sel.id] ? ` · round ${feeds[sel.id].round}` : ""}</div></div>
              <div className="space-y-3">
                {Object.entries(sel.source).map(([key, src]) => (
                  <div key={key} className="border-t border-line pt-3">
                    <div className="flex justify-between gap-2"><span className="text-sm font-semibold">{SRC_LABEL[key] ?? key}</span><span className="truncate text-xs text-muted">{src.file}</span></div>
                    <div className="mt-1 text-xs text-muted">{src.attribution}</div>
                    <div className="mt-2 break-all font-mono text-[10px]">SHA-256 {src.sha256}</div>
                    <a href={src.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-[var(--brass-text)] hover:underline">Open source <ArrowUpRight size={12} className="inline-block align-[-2px]" aria-hidden /></a>
                  </div>
                ))}
              </div>
              <Link href={`/markets?m=${encodeURIComponent(sel.id)}`} className="mt-5 block rounded-full py-3 text-center text-sm font-semibold text-white" style={{ background: GOLD_GRAD }}>Trade this feed</Link>
            </>
          ) : <p className="text-sm text-muted">Pick a feed to see its source files and hashes.</p>}
        </div>
        }
      />
    </div>
  );
}
