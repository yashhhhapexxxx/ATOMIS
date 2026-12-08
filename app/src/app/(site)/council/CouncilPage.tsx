"use client";
// /council (Oracle). Laid out like Chainlink Data Feeds: one searchable table of every feed is the page;
// a row opens the feed's detail (answer, round, history, the source files behind it with their SHA-256
// hashes). Below the table: latest prints, how a print is made, and the council itself.
import { ArrowUpRight, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { pda, programs } from "@/chain";
import { cityName, fmtLevel, useChain, useHistory, useTiles, type Tile } from "@/lib/data";
import { SourceBadge, SRC_LABEL } from "@/components/ui";
import MarketIcon from "@/components/MarketIcon";
import { AssetCell, BigStats, Chips, ListCard, PageHead, RowArrow, rowCls } from "@/components/kit";
import { poll } from "@/lib/poll";

const EASE = [0.32, 0.72, 0, 1] as const;
const ago = (ts: number) => { const s = Date.now() / 1000 - ts; return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };
const short = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;

export default function CouncilPage() {
  const tiles = useTiles();
  const chain = useChain();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"all" | "home" | "rent" | "other">("all");
  const [open, setOpen] = useState<Tile | null>(null);
  const councilQuery = useQuery({
    queryKey: ["oracle", "council"], refetchInterval: poll(30_000),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: async () => programs().oracle.account.council.fetch(pda.council()) as Promise<any>,
  });
  const council = councilQuery.data;
  const all = useMemo(() => tiles.data?.tiles ?? [], [tiles.data]);
  const feeds = chain.data?.feeds ?? {};
  const tileById = useMemo(() => new Map(all.map((t) => [t.id, t])), [all]);
  const kindOf = (t: Tile) => (t.kind === "home" ? "home" : t.kind === "rent" ? "rent" : "other");
  const rows = all.filter((t) => (kind === "all" || kindOf(t) === kind) && `${t.name} ${t.id}`.toLowerCase().includes(query.toLowerCase()));
  const live = Object.values(feeds);
  const paused = live.filter((f) => f.paused);
  const latest = [...live].filter((f) => f.asOf > 0).sort((a, b) => b.asOf - a.asOf).slice(0, 6);
  const homeTiles = all.filter((t) => t.kind === "home");
  const withThree = homeTiles.filter((t) => (t.oracle?.independent_sources ?? 0) >= 3).length;
  const threshold = council ? Number(council.threshold) : null;

  return (
    <div className="pf">
      <PageHead eyebrow="Oracle · council of appraisers" title="Every number, traced to its source."
        sub="Every price from public data, agreed by a council." />

      <BigStats items={[
        { label: "Live feeds", value: chain.isSuccess ? live.length : null },
        { label: "Council threshold", node: council ? <span>{threshold} <span className="pf-muted">of {Number(council.n)}</span></span> : "–" },
        { label: "3-source home feeds", node: <span>{withThree} <span className="pf-muted">/ {homeTiles.length}</span></span> },
        { label: "Paused feeds", value: chain.isSuccess ? paused.length : null },
      ]} />

      {paused.length > 0 && (
        <div className="pf-card or-paused">
          <span className="pf-label">Paused feeds · trading waits for the next council round</span>
          <div className="or-paused-list">{paused.map((f) => { const t = tileById.get(f.tile); return <button key={f.feed} onClick={() => t && setOpen(t)} className="pf-pill is-down">{t ? cityName(t) : f.tile}</button>; })}</div>
        </div>
      )}

      <ListCard minWidth={820} maxHeight="min(560px, 64svh)"
        toolbar={<>
          <Chips items={[["all", "All"], ["home", "Homes"], ["rent", "Rents"], ["other", "Real-World"]] as const} value={kind} onChange={setKind} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find any feed" aria-label="Find any feed" className="ml-auto w-56" />
          <span className="text-xs text-muted num">{rows.length} feeds</span>
        </>}
        cols={[{ label: "Feed" }, { label: "Value", align: "right" }, { label: "Sources" }, { label: "Round", align: "right" }, { label: "Last update", align: "right" }, { label: "Status", align: "right" }, { label: "" }]}>
        {rows.map((t) => {
          const f = feeds[t.id];
          const active = open?.id === t.id;
          return (
            <tr key={t.id} onClick={() => setOpen(t)} className={rowCls(active)}>
              <td className="px-5 py-4"><AssetCell t={t} title={cityName(t)} sub={<span className="font-mono text-[11px]">{t.id}</span>} /></td>
              <td className="px-5 py-4 text-right num">{fmtLevel(t, f?.value ?? t.level)}<div className="text-[12px] text-[var(--text-3)]">{t.as_of}</div></td>
              <td className="px-5 py-4"><SourceBadge t={t} /></td>
              <td className="px-5 py-4 text-right num">{f ? f.round : "–"}</td>
              <td className="px-5 py-4 text-right num text-muted">{f?.asOf ? ago(f.asOf) : "–"}</td>
              <td className="px-5 py-4 text-right">{f?.paused ? <span className="pf-pill is-down">Paused</span> : f ? <span className="pf-pill is-up">Live</span> : <span className="pf-pill">Offline</span>}</td>
              <td className="px-5 py-4 text-right"><RowArrow active={active} onClick={() => setOpen(t)} label={`Inspect ${t.id}`} /></td>
            </tr>
          );
        })}
      </ListCard>

      <div className="pf-row3">
        <section className="pf-card pf-pad">
          <div className="pf-title">Latest prints</div>
          {latest.length === 0 ? <p className="or-empty">{chain.isLoading ? "Reading feeds…" : "No prints read from this cluster yet."}</p> : (
            <ul className="or-prints">
              {latest.map((f) => {
                const t = tileById.get(f.tile);
                const prev = f.history.length > 1 ? f.history[f.history.length - 2].value : null;
                const chg = prev ? ((f.value - prev) / prev) * 100 : null;
                return (
                  <li key={f.feed}>
                    <button onClick={() => t && setOpen(t)}>
                      {t && <MarketIcon t={t} size={28} />}
                      <span className="or-prints-n"><b>{t ? cityName(t) : f.tile}</b><small>round {f.round} · {ago(f.asOf)}</small></span>
                      <span className="or-prints-v num">{t ? fmtLevel(t, f.value) : f.value.toFixed(2)}
                        {chg != null && <small className={chg >= 0 ? "text-up" : "text-down"}>{chg >= 0 ? "+" : ""}{chg.toFixed(2)}%</small>}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="pf-card pf-pad">
          <div className="pf-title">How a print is made</div>
          <ol className="or-steps">
            {[["Fetch", "Indexers download Zillow, Realtor.com, FHFA and FRED files and hash each one."],
              ["Commit", "Each council member submits a hash of their value. Nobody can copy another member."],
              ["Reveal", `Members reveal; the median prints once ${threshold ?? "a threshold of"} agree.`],
              ["Guard", "A move beyond the feed's limit pauses it. Markets resolve on the target round only."]].map(([h, p], i) => (
              <li key={h}><span className="or-step-n num">{i + 1}</span><span><b>{h}.</b> {p}</span></li>
            ))}
          </ol>
        </section>

        <section className="pf-card pf-pad">
          <div className="pf-title-row"><span className="pf-title">Council members</span>{council && <span className="text-xs text-muted">{threshold} of {Number(council.n)} must agree</span>}</div>
          {council ? (
            <div className="or-members">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {council.members.slice(0, Number(council.n)).map((m: any, i: number) => (
                <div key={m.toBase58()} className="pf-mini"><div className="pf-label">Member {i + 1}</div><div className="font-mono text-xs mt-1" title={m.toBase58()}>{short(m.toBase58())}</div></div>
              ))}
            </div>
          ) : <p className="or-empty">{councilQuery.isLoading ? "Loading council…" : "The price council is not set up on this network yet. Prices below come from the published data files."}</p>}
        </section>
      </div>

      <AnimatePresence>
        {open && (
          <>
            <motion.div className="pf-scrim" onClick={() => setOpen(null)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
            <motion.aside role="dialog" aria-label={`${cityName(open)} feed`} className="pf-drawer"
              initial={{ x: "104%" }} animate={{ x: 0 }} exit={{ x: "104%" }} transition={{ duration: 0.45, ease: EASE }}>
              <FeedDetail t={open} f={feeds[open.id]} onClose={() => setOpen(null)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Chainlink-style feed detail: the answer, its round, the trailing history, and every source behind it. */
function FeedDetail({ t, f, onClose }: { t: Tile; f?: { value: number; round: number; asOf: number; paused: boolean }; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  const hist = useHistory(t.id).data?.slice(-36) ?? [];
  return (
    <div className="pf-dr">
      <div className="pf-dr-head">
        <AssetCell t={t} title={cityName(t)} sub={<span className="font-mono text-[11px]">{t.id}</span>} size={40} />
        <button onClick={onClose} className="pf-x" aria-label="Close"><X size={18} /></button>
      </div>
      <div className="pf-dr-sec">
        <div className="pf-label">Consensus value</div>
        <div className="or-answer num">{fmtLevel(t, f?.value ?? t.level)}</div>
        <div className="pf-stat-s">data period {t.as_of}{f ? ` · round ${f.round}` : ""}{f?.asOf ? ` · ${ago(f.asOf)}` : ""}</div>
        {hist.length > 1 && <Spark pts={hist.map((h) => h.v)} />}
        {hist.length > 1 && <div className="pf-axis"><span>{hist[0].d.slice(0, 7)}</span><span>{hist[hist.length - 1].d.slice(0, 7)}</span></div>}
      </div>
      <div>
        <div className="pf-title-row"><span className="pf-title">Sources</span><SourceBadge t={t} /></div>
        <ul className="or-src">
          {Object.entries(t.source).map(([key, src]) => (
            <li key={key}>
              <div className="pf-title-row"><b>{SRC_LABEL[key] ?? key}</b><span className="or-src-file">{src.file}</span></div>
              <p>{src.attribution}</p>
              <code>SHA-256 {src.sha256}</code>
              <a href={src.url} target="_blank" rel="noreferrer">Open source <ArrowUpRight size={12} aria-hidden /></a>
            </li>
          ))}
        </ul>
      </div>
      <div className="pf-dr-foot">
        <Link href={`/markets?m=${encodeURIComponent(t.id)}`} className="pf-btn pf-btn-dark">Trade this feed <ArrowUpRight size={14} aria-hidden /></Link>
      </div>
    </div>
  );
}

function Spark({ pts }: { pts: number[] }) {
  const W = 400, H = 90, lo = Math.min(...pts), hi = Math.max(...pts);
  const d = pts.map((v, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * W).toFixed(1)},${(H - 4 - ((v - lo) / (hi - lo || 1)) * (H - 8)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="or-spark" aria-hidden>
      <motion.path d={d} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: EASE }} />
    </svg>
  );
}
