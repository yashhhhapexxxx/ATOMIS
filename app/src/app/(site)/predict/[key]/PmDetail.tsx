"use client";
import { ArrowLeft } from "@phosphor-icons/react";
// One prediction market: info card, chance, probability history, description, stats and the trade card.
import { useState } from "react";
import Link from "next/link";
import { pda } from "@/chain";
import { leff } from "@/chain/math";
import { useTiles, usd } from "@/lib/data";
import { category, describe, fmtRef, label, left, priceCurve, releaseDate, useNow, usePmMarkets, type PmView, pmStatus } from "@/lib/pm";
import { usePmHistory, type HistPoint } from "@/lib/pmHistory";
import PmCard from "@/components/PmCard";
import PmGauge from "@/components/PmGauge";
import PmInfoCard from "@/components/PmInfoCard";

export default function PmDetail({ marketKey }: { marketKey: string }) {
  const pm = usePmMarkets();
  const tiles = useTiles();
  const now = useNow();
  if (pm.isLoading || tiles.isLoading) return <p className="text-muted">Loading market…</p>;
  const m = pm.data?.find((x) => x.key === marketKey);
  if (!m) return <NotFound marketKey={marketKey} />;
  const t = tiles.data?.tiles.find((x) => pda.feed(x.id).toBase58() === m.feed);
  const city = label(t, m.tileId);
  const desc = describe(m, t);
  const status = pmStatus(m, now);
  const hasPrice = m.l > 0 && Number.isFinite(m.d) && Number.isFinite(m.pYes);

  return (
    <div className="space-y-6">
      <Link href="/predict" className="inline-flex text-sm font-semibold text-muted hover:text-text"><ArrowLeft size={14} className="inline-block align-[-2px]" aria-hidden /> All markets</Link>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          <PmInfoCard m={m} category={category(t)} city={city} now={now} />

          <section className="grid gap-5 rounded-[22px] border border-line bg-surface p-5 md:grid-cols-[auto_1fr] md:items-center">
            <div className="flex flex-col items-center gap-3">
              <PmGauge p={m.pYes} size={170} />
              <div className="grid w-full grid-cols-2 gap-2">
                <span className="num rounded-xl bg-up/10 px-3 py-2 text-center text-sm font-semibold text-up">Yes {(m.pYes * 100).toFixed(1)}¢</span>
                <span className="num rounded-xl bg-down/10 px-3 py-2 text-center text-sm font-semibold text-down">No {((1 - m.pYes) * 100).toFixed(1)}¢</span>
              </div>
            </div>
            <div className="text-sm text-muted">
              <p className="text-base font-semibold text-text">Chance: {Math.round(m.pYes * 100)}% YES</p>
              <p className="mt-1">Status: <span className="font-semibold text-text">{status}</span></p>
              <p className="mt-1">Reference value {fmtRef(m, t)} · print on {releaseDate(m)}</p>
            </div>
          </section>

          {hasPrice ? <HistoryChart m={m} now={now} /> : <Empty title="No price data yet" text="This market has no pm-AMM state to chart." />}

          <section className="space-y-3 rounded-[22px] border border-line bg-surface p-5">
            <h2 className="text-lg font-bold">Description</h2>
            <ul className="space-y-2 text-sm leading-relaxed text-muted">
              {desc.map((line, i) => <li key={i} className={line.startsWith("Source:") ? "font-semibold text-text" : ""}>{line}</li>)}
            </ul>
          </section>

          <section className="grid grid-cols-2 gap-3 rounded-[22px] border border-line bg-surface p-5 md:grid-cols-3">
            <Stat label="Volume" value={usd(m.volume)} />
            <Stat label="Time left" value={m.resolved ? "Resolved" : status === "CLOSED" ? "Closed" : left(m.expiryTs - now)} />
            <Stat label="Round" value={`${m.roundTarget}`} />
            <Stat label="Liquidity (L)" value={usd(m.l)} />
            <Stat label="Release date" value={releaseDate(m)} />
            <Stat label="Oracle" value="3-of-5 council" />
          </section>

          {hasPrice && <CurveCard m={m} now={now} />}
        </div>

        <aside className="xl:sticky xl:top-[136px]">
          <PmCard key={m.key} m={m} city={city} unit={t?.unit ?? "USD"} header={false} />
        </aside>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[var(--surface-sunk)]/60 p-3">
      <div className="text-[11px] font-semibold tracking-[1.2px] text-muted">{label}</div>
      <div className="num mt-1 font-bold">{value}</div>
    </div>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-[22px] border border-dashed border-line bg-surface p-8 text-center">
      <div className="font-semibold">{title}</div>
      <p className="mt-1 text-sm text-muted">{text}</p>
    </div>
  );
}

function NotFound({ marketKey }: { marketKey: string }) {
  return (
    <div className="rounded-[22px] border border-line bg-surface p-10 text-center">
      <h1 className="text-xl font-bold">Market not found</h1>
      <p className="mt-2 text-sm text-muted">No market at {marketKey.slice(0, 8)}…. It may not have loaded yet, or the address is wrong.</p>
      <Link href="/predict" className="mt-4 inline-block rounded-full bg-[var(--primary)] px-5 py-2 text-sm font-semibold text-[var(--on-primary)]">Back to Predict</Link>
    </div>
  );
}

const RANGES = { "1H": 3600, "1D": 86400, "1W": 604800, ALL: Infinity } as const;
type Range = keyof typeof RANGES;
const W = 640, H = 220, PL = 44, PR = 12, PT = 12, PB = 26;

/** Probability over time: the opening price, then the price after every on-chain trade, then the live price. */
function HistoryChart({ m, now }: { m: PmView; now: number }) {
  const hist = usePmHistory(m.key);
  const [range, setRange] = useState<Range>("ALL");
  const [hover, setHover] = useState<number | null>(null);
  const opening = hist.data?.opening ?? null;
  const trades = hist.data?.trades ?? [];
  const noTrades = trades.length === 0;

  // Always a line. No trades: a flat line at the opening price (or the live price if the opening is not found,
  // or while the history loads). With trades: opening, every trade, then the live price.
  let series: HistPoint[];
  if (trades.length) series = [...(opening ? [opening] : []), ...trades, { t: now, p: m.pYes }];
  else series = [opening ?? { t: now - 1, p: m.pYes }, { t: now, p: opening ? opening.p : m.pYes }];

  const cutoff = range === "ALL" ? -Infinity : now - RANGES[range];
  const inside = series.filter((p) => p.t >= cutoff);
  const before = range === "ALL" ? undefined : series.filter((p) => p.t < cutoff).pop();
  const pts = before ? [{ t: cutoff, p: before.p }, ...inside] : inside;
  const t0 = range === "ALL" ? (pts[0]?.t ?? now - 1) : cutoff;
  const t1 = now;
  const x = (t: number) => PL + ((t - t0) / Math.max(1e-9, t1 - t0)) * (W - PL - PR);
  const y = (p: number) => PT + (1 - p) * (H - PT - PB);
  const path = pts.map((pt, i) => (i === 0 ? `M${x(pt.t)} ${y(pt.p)}` : `H${x(pt.t)} V${y(pt.p)}`)).join(" ") + (pts.length ? ` H${x(t1)}` : "");

  const fmt = (t: number) => new Date(t * 1000).toLocaleString("en-US", range === "1H" || range === "1D"
    ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" });
  const hovered = hover !== null && pts.length ? (pts.filter((p) => p.t <= hover).pop() ?? pts[0]) : null;

  return (
    <section className="space-y-3 rounded-[22px] border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Chance over time</h2>
          <p className="text-xs text-muted">YES probability from on-chain trades</p>
        </div>
        <div className="flex gap-1 rounded-full border border-line bg-surface p-1 text-xs font-semibold">
          {(Object.keys(RANGES) as Range[]).map((r) => (
            <button key={r} onClick={() => setRange(r)} aria-pressed={range === r}
              className={`rounded-full px-3 py-1 ${range === r ? "bg-[var(--primary)] text-[var(--on-primary)]" : "text-muted hover:text-text"}`}>{r}</button>
          ))}
        </div>
      </div>

      {pts.length === 0 ? <p className="py-16 text-center text-sm text-muted">No price points in this range yet.</p>
        : (
          <div className="relative" onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const xv = ((e.clientX - r.left) / r.width) * W;
            setHover(t0 + ((xv - PL) / (W - PL - PR)) * (t1 - t0));
          }} onPointerLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-none" role="img" aria-label="YES probability over time">
              {[0, 0.25, 0.5, 0.75, 1].map((g) => (
                <g key={g}>
                  <line x1={PL} x2={W - PR} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeDasharray="2 4" />
                  <text x={PL - 6} y={y(g) + 4} textAnchor="end" className="fill-current text-[10px] opacity-60">{Math.round(g * 100)}%</text>
                </g>
              ))}
              {pts.length > 1 && <path d={path} fill="none" stroke="var(--brass)" strokeWidth="2.2" strokeLinejoin="round" />}
              {pts.length === 1 && <circle cx={x(pts[0].t)} cy={y(pts[0].p)} r="3.5" fill="var(--brass)" />}
              <circle cx={x(t1)} cy={y(pts[pts.length - 1].p)} r="4" fill="var(--brass)" stroke="#fff" strokeWidth="1.5" />
              {hovered && <line x1={x(hovered.t)} x2={x(hovered.t)} y1={PT} y2={H - PB} stroke="var(--brass-text)" strokeOpacity="0.5" />}
              <text x={PL} y={H - 6} className="fill-current text-[10px] opacity-60">{fmt(t0)}</text>
              <text x={W - PR} y={H - 6} textAnchor="end" className="fill-current text-[10px] opacity-60">{fmt(t1)}</text>
            </svg>
            {hovered && (
              <div className="pointer-events-none absolute top-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow" style={{ left: `${Math.min(80, Math.max(0, (x(hovered.t) / W) * 100))}%` }}>
                <div className="num text-base font-bold text-[var(--brass-text)]">{(hovered.p * 100).toFixed(1)}% YES</div>
                <div className="text-muted">{new Date(hovered.t * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div>
              </div>
            )}
          </div>
        )}

      <p className="text-xs text-muted">
        {hist.isLoading ? "Loading trade history… the line is the price so far."
          : hist.isError ? "Could not load trade history from the RPC. The line is the live price."
          : noTrades ? (opening ? "No trades yet. The line is the opening price." : "No trades yet. The opening price was not found, so the line is the live price.")
          : opening ? "Opening price, then the price after each on-chain trade, then the live price." : "Opening price not found in the recent transactions."}
      </p>
    </section>
  );
}

/** The pm-AMM price curve across the pool position, with today's point marked. Not a history. */
function CurveCard({ m, now }: { m: PmView; now: number }) {
  const le = leff(m.l, m.expiryTs - now);
  const curve = priceCurve(m, le);
  const CW = 600, CH = 160;
  const line = curve.map((c, i) => `${(i / (curve.length - 1)) * CW},${CH - 14 - c.p * (CH - 28)}`).join(" ");
  const dx = ((Math.max(-3 * m.l, Math.min(3 * m.l, m.d)) + 3 * m.l) / (6 * m.l)) * CW;
  const dy = CH - 14 - m.pYes * (CH - 28);
  return (
    <section className="space-y-2 rounded-[22px] border border-line bg-surface p-5">
      <h2 className="text-lg font-bold">pm-AMM price curve</h2>
      <p className="text-xs text-muted">Pricing curve. The dot is the current price.</p>
      <svg viewBox={`0 0 ${CW} ${CH}`} className="h-auto w-full" role="img" aria-label="pm-AMM price curve">
        <polyline points={line} fill="none" stroke="var(--predict)" strokeWidth="2.5" strokeLinejoin="round" />
        <circle cx={dx} cy={dy} r="5" fill="var(--brass)" stroke="#fff" strokeWidth="1.5" />
        <text x="0" y={CH - 1} className="fill-current text-[10px] opacity-60">−3L</text>
        <text x={CW / 2} y={CH - 1} textAnchor="middle" className="fill-current text-[10px] opacity-60">pool position</text>
        <text x={CW} y={CH - 1} textAnchor="end" className="fill-current text-[10px] opacity-60">+3L</text>
      </svg>
    </section>
  );
}
