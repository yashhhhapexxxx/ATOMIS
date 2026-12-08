"use client";
import { CaretRight, Check } from "@phosphor-icons/react";
// Shared layout kit for every app page (Zona-style format, Atomis palette: gold, white, a little pink).
// Order on a page: big stats row → listing table (left) + action card (right) → price ticker (fixed, bottom).
import Link from "next/link";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { playHalftone } from "@/lib/halftone";
import CountUp from "@/components/reactbits/CountUp";
import MarketIcon from "@/components/MarketIcon";
import { cityName, fmtLevel, pct, useChain, useTiles, type Tile } from "@/lib/data";

export const GOLD = "var(--brass)";
export const GOLD_DEEP = "var(--brass-text)";
export const INK = "var(--dark)";
export const PINK = "var(--predict)";
export const BLUSH = "var(--predict-tint)";
export const CREAM = "var(--surface-sunk)";
export const GOLD_GRAD = "var(--brass)";
/** Primary call-to-action: solid brass with ink text. */
export const CTA_GRAD = "var(--brass)";
export const DARK_GOLD = "var(--dark)";

/** Theme tokens for the app shell (overrides globals.css inside the (site) layout). */
export const APP_THEME = { background: "var(--bg)" } as CSSProperties;

/** Page title row: eyebrow + headline. Kept short so the stats lead. */
export function PageHead({ eyebrow, title, sub }: { eyebrow: string; title: ReactNode; sub?: string }) {
  return (
    <header className="rise">
      <div className="text-[13px] font-medium text-muted">{eyebrow}</div>
      <h1 className="mt-2 text-[28px] sm:text-[36px] leading-[1.15]">{title}</h1>
      {sub && <p className="mt-2 max-w-2xl text-sm text-muted">{sub}</p>}
    </header>
  );
}

export interface BigStat { label: string; node?: ReactNode; value?: number | null; prefix?: string; suffix?: string; decimals?: number; compact?: boolean; tone?: "up" | "down" }
/** "Total Market $36.32K" row: label over a big number, no boxes. */
export function BigStats({ items }: { items: BigStat[] }) {
  return (
    <section className="flex flex-wrap gap-x-14 gap-y-4">
      {items.map((s) => (
        <div key={s.label}>
          <div className="text-[15px] text-muted">{s.label}</div>
          <div className={`num mt-1 text-[34px] font-bold tracking-[-0.02em] ${s.tone === "up" ? "text-up" : s.tone === "down" ? "text-down" : ""}`}>
            {s.node != null ? s.node : s.value == null ? "–" : <CountUp to={s.value} prefix={s.prefix ?? ""} suffix={s.suffix ?? ""} decimals={s.decimals ?? 0} separator="," format={s.compact ? "compact" : "standard"} duration={1.2} />}
          </div>
        </div>
      ))}
    </section>
  );
}

/** Two-column body: listing on the left, sticky action card on the right. */
export function SplitLayout({ list, side }: { list: ReactNode; side: ReactNode }) {
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="min-w-0">{list}</div>
      <aside className="xl:sticky xl:top-24">{side}</aside>
    </div>
  );
}

export interface Col { label: ReactNode; align?: "left" | "right"; className?: string }
/** The listing shell: rounded white card, optional toolbar, header row, rows. */
export function ListCard({ toolbar, cols, children, footer, minWidth = 860 }: { toolbar?: ReactNode; cols: Col[]; children: ReactNode; footer?: ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-hidden rounded-[22px] border border-line bg-surface shadow-[0_20px_60px_-30px_rgba(138,106,56,0.25)]">
      {toolbar && <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">{toolbar}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm" style={{ minWidth }}>
          <thead><tr className="border-b border-line text-[13px] text-muted">
            {cols.map((c, i) => <th key={i} className={`px-5 py-4 font-medium ${c.align === "right" ? "text-right" : "text-left"} ${c.className ?? ""}`}>{c.label}</th>)}
          </tr></thead>
          <tbody>{children}</tbody>
        </table>
      </div>
      {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
    </div>
  );
}

/** Row classes: the selected row gets a blush fill and a gold edge. */
export const rowCls = (active: boolean) =>
  `cursor-pointer border-b border-line/70 last:border-0 transition-colors ${active ? "bg-[var(--predict-tint)] shadow-[inset_3px_0_0_var(--brass)]" : "hover:bg-[var(--bg)]"}`;

/** The square button at the end of a row: a check when selected, a caret otherwise (links out when href is set). */
export function RowArrow({ active, href, onClick, label = "Open" }: { active: boolean; href?: string; onClick?: () => void; label?: string }) {
  const cls = `grid h-11 w-11 place-items-center rounded-xl border transition ${active ? "border-[var(--brass)] bg-[var(--surface-sunk)] text-[var(--brass-text)]" : "border-line text-muted hover:border-[var(--brass)] hover:text-[var(--brass-text)]"}`;
  const icon = active ? <Check size={16} weight="bold" aria-hidden /> : <CaretRight size={16} aria-hidden />;
  return href ? <Link href={href} aria-label={label} className={cls} onClick={(e) => e.stopPropagation()}>{icon}</Link>
    : <button aria-label={label} className={cls} onClick={(e) => { e.stopPropagation(); onClick?.(); }}>{icon}</button>;
}

/** Asset cell: round icon, bold ticker, price (or subtitle) underneath. */
export function AssetCell({ t, title, sub, size = 38 }: { t?: Tile; title: ReactNode; sub?: ReactNode; size?: number }) {
  return (
    <span className="flex items-center gap-3">
      {t ? <MarketIcon t={t} size={size} /> : <span className="rounded-full" style={{ width: size, height: size, background: GOLD_GRAD }} />}
      <span className="min-w-0"><span className="block truncate font-bold tracking-tight">{title}</span>{sub != null && <span className="block truncate text-[13px] text-muted">{sub}</span>}</span>
    </span>
  );
}

/** Pill tabs (Supply / Withdraw / Borrow / Repay style). */
export function Tabs<T extends string>({ tabs, value, onChange, full = true }: { tabs: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; full?: boolean }) {
  return (
    <div className={`flex gap-2 ${full ? "" : "flex-wrap"}`}>
      {tabs.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)} aria-pressed={value === k}
          className={`${full ? "flex-1" : ""} rounded-xl border px-4 py-3 text-sm font-semibold transition ${value === k ? "border-transparent text-[var(--dark)]" : "border-line text-muted hover:text-text"}`}
          style={value === k ? { background: CTA_GRAD } : undefined}>{l}</button>
      ))}
    </div>
  );
}

/** Filter chips for a toolbar (dark pill when active). */
export function Chips<T extends string>({ items, value, onChange }: { items: readonly (readonly [T, ReactNode])[]; value: T; onChange: (v: T) => void }) {
  return (
    <>{items.map(([k, l]) => (
      <button key={k} onClick={() => onChange(k)} className={`rounded-full px-4 py-2 text-sm ${value === k ? "bg-[var(--primary)] font-semibold text-[var(--on-primary)]" : "text-muted hover:bg-[var(--surface-sunk)]"}`}>{l}</button>
    ))}</>
  );
}

/** Action card shell (the right-hand panel). */
export function ActionCard({ children }: { children: ReactNode }) {
  return <div className="space-y-5 rounded-[22px] border border-line bg-surface p-6 shadow-[0_20px_60px_-30px_rgba(232,170,182,0.45)]">{children}</div>;
}

/** Big amount input with a token chip on the right and a $ value under it. */
export function AmountBox({ value, onChange, unit = "USDC", sub, t, max }: { value: number; onChange: (v: number) => void; unit?: string; sub?: ReactNode; t?: Tile; max?: number }) {
  return (
    <div className="rounded-2xl bg-[var(--surface-sunk)]/70 px-5 py-4">
      <div className="flex items-center gap-3">
        <input type="number" min={0} max={max} value={Number.isFinite(value) && value !== 0 ? value : ""} placeholder="0"
          onChange={(e) => onChange(Math.max(0, Number(e.target.value)))} className="num w-full min-w-0 bg-transparent text-3xl font-semibold outline-none placeholder:text-[var(--text-2)]" />
        <span className="flex shrink-0 items-center gap-2 rounded-full bg-surface px-3 py-2 text-sm font-semibold shadow-sm">
          {t ? <MarketIcon t={t} size={20} /> : <span className="grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: GOLD_GRAD }}>$</span>}{unit}
        </span>
      </div>
      {sub != null && <div className="mt-1 text-sm text-muted num">{sub}</div>}
    </div>
  );
}

/** 25% / 50% / 75% / Max chips. */
export function PctChips({ onPick, disabled }: { onPick: (f: number) => void; disabled?: boolean }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <button key={f} disabled={disabled} onClick={() => onPick(f)} className="rounded-lg border border-line py-2 text-xs text-muted transition hover:border-[var(--brass)] hover:text-[var(--brass-text)] disabled:opacity-40">{f === 1 ? "Max" : `${f * 100}%`}</button>
      ))}
    </div>
  );
}

/** Label/value lines; `boxed` draws the Health Factor-style panel. */
export function InfoRows({ rows, boxed }: { rows: { label: ReactNode; value: ReactNode; dot?: string; tone?: "up" | "down" }[]; boxed?: boolean }) {
  return (
    <dl className={`space-y-3 text-sm ${boxed ? "rounded-2xl border border-line p-4" : ""}`}>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-2 text-muted">{r.dot && <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.dot }} />}{r.label}</dt>
          <dd className={`num font-semibold ${r.tone === "up" ? "text-up" : r.tone === "down" ? "text-down" : ""}`}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Full-width primary button. */
export function Cta({ children, onClick, disabled, busy }: { children: ReactNode; onClick?: () => void; disabled?: boolean; busy?: boolean }) {
  return (
    <button data-fx onClick={onClick} disabled={disabled || busy} className={`cta ${busy ? "fx-busy" : ""}`}>
      {busy ? "Confirm in wallet…" : children}
    </button>
  );
}

/** Result line under an action. A success also plays the liquid halftone wave over the card it sits in
 *  (only successes: a failure should feel calm, not celebrated). */
export function Notice({ msg }: { msg: { ok: boolean; text: string } | null }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!msg?.ok || !el) return;
    const card = el.closest<HTMLElement>("[data-wave-root], .card, .rounded-2xl, .rounded-\[22px\], section") ?? el.parentElement!;
    const r = card.getBoundingClientRect(), n = el.getBoundingClientRect();
    const c = document.createElement("canvas");
    Object.assign(c.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
      borderRadius: getComputedStyle(card).borderRadius, pointerEvents: "none", zIndex: "60" });
    document.body.appendChild(c);
    playHalftone(c, { x: n.left - r.left + n.width / 2, y: n.top - r.top + n.height / 2, glitch: card }).then(() => c.remove());
    return () => c.remove();
  }, [msg]);
  if (!msg) return null;
  return <p ref={ref} role="status" className={`rounded-xl px-4 py-2 text-sm ${msg.ok ? "bg-[var(--up-tint)] text-[var(--up)]" : "bg-[var(--surface-sunk)] text-down"}`}>{msg.text}</p>;
}

/** Fixed price tape along the bottom of every app page. Pinned cities first, then the largest markets. */
export function Ticker() {
  const tiles = useTiles();
  const chain = useChain();
  const live = chain.data?.live ?? {};
  const pin = ["MIAMI-HOME", "SF-HOME", "NYC-HOME"];
  const list = (tiles.data?.tiles ?? []).filter((t) => live[t.id] || pin.includes(t.id) || t.kind === "macro")
    .sort((a, b) => { const ia = pin.indexOf(a.id), ib = pin.indexOf(b.id); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || (a.size_rank ?? 9e9) - (b.size_rank ?? 9e9); })
    .slice(0, 24);
  if (!list.length) return null;
  const item = (t: Tile, k: string) => (
    <Link key={k} href={`/markets?m=${encodeURIComponent(t.id)}`} className="flex shrink-0 items-center gap-2 border-r border-line px-5 text-sm hover:text-[var(--brass-text)]">
      <MarketIcon t={t} size={20} />
      <b className="font-semibold">{t.kind === "macro" || t.id === "US-DINING" ? t.id.replace(/^US-/, "") : cityName(t).replace(/,.*$/, "")}{t.kind === "rent" ? " Rent" : ""}</b>
      <span className="num text-muted">{fmtLevel(t, live[t.id]?.index ?? t.level)}</span>
      <span className={`num text-xs ${(t.yoy_pct ?? 0) >= 0 ? "text-up" : "text-down"}`}>{pct(t.yoy_pct, 1)}</span>
    </Link>
  );
  return (
    <div className="ticker-bar fixed inset-x-0 bottom-0 z-30 overflow-hidden">
      <div className="ticker-track flex w-max py-3">{list.map((t) => item(t, t.id))}{list.map((t) => item(t, `${t.id}-b`))}</div>
      <style>{`.ticker-track{animation:atomis-tick 70s linear infinite}.ticker-track:hover{animation-play-state:paused}@keyframes atomis-tick{from{transform:translateX(0)}to{transform:translateX(-50%)}}@media (prefers-reduced-motion:reduce){.ticker-track{animation:none}}`}</style>
    </div>
  );
}
