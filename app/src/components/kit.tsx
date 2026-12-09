"use client";
import { CaretRight, Check } from "@phosphor-icons/react";
// Shared layout kit for every app page. Same look as the Portfolio dashboard: 24px cards with a hairline,
// grey labels over large light numbers, dark pills for the active choice, brass only as an accent.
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
export function PageHead({ eyebrow, title, sub, actions }: { eyebrow?: string; title: ReactNode; sub?: string; actions?: ReactNode }) {
  return (
    <header className="pf-head rise">
      <div>
        {eyebrow && <div className="kit-eyebrow">{eyebrow}</div>}
        <h1 className="pf-h1">{title}</h1>
        {sub && <p className="pf-sub">{sub}</p>}
      </div>
      {actions && <div className="pf-actions">{actions}</div>}
    </header>
  );
}

export interface BigStat { label: string; node?: ReactNode; value?: number | null; prefix?: string; suffix?: string; decimals?: number; compact?: boolean; tone?: "up" | "down" }
/** "Total Market $36.32K" row: label over a big number, no boxes. */
export function BigStats({ items }: { items: BigStat[] }) {
  return (
    <section className="kit-stats">
      {items.map((s) => (
        <div key={s.label} className="pf-card pf-stat">
          <div className="pf-label">{s.label}</div>
          <div className={`num pf-stat-v ${s.tone === "up" ? "text-up" : s.tone === "down" ? "text-down" : ""}`}>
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
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0">{list}</div>
      <aside className="xl:sticky xl:top-24">{side}</aside>
    </div>
  );
}

export interface Col { label: ReactNode; align?: "left" | "right"; className?: string }
/** The listing shell: rounded white card, optional toolbar, header row, rows. */
export function ListCard({ toolbar, cols, children, footer, minWidth = 860, maxHeight }: { toolbar?: ReactNode; cols: Col[]; children: ReactNode; footer?: ReactNode; minWidth?: number; maxHeight?: string }) {
  return (
    <div className="pf-card overflow-hidden">
      {toolbar && <div className="kit-toolbar">{toolbar}</div>}
      <div className={`overflow-x-auto ${maxHeight ? "kit-scroll" : ""}`} style={maxHeight ? { maxHeight } : undefined} {...(maxHeight ? { "data-lenis-prevent": true } : {})}>
        <table className="w-full text-sm" style={{ minWidth }}>
          <thead className={maxHeight ? "kit-sticky" : undefined}><tr className="border-b border-line text-[12px] text-[var(--text-3)]">
            {cols.map((c, i) => <th key={i} className={`px-5 py-3 font-medium whitespace-nowrap ${c.align === "right" ? "text-right" : "text-left"} ${c.className ?? ""}`}>{c.label}</th>)}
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
  `cursor-pointer border-b border-line last:border-0 transition-colors ${active ? "bg-[var(--surface-sunk)] shadow-[inset_2px_0_0_var(--text)]" : "hover:bg-[var(--surface-sunk)]"}`;

/** The square button at the end of a row: a check when selected, a caret otherwise (links out when href is set). */
export function RowArrow({ active, href, onClick, label = "Open" }: { active: boolean; href?: string; onClick?: () => void; label?: string }) {
  const cls = `grid h-9 w-9 place-items-center rounded-[10px] transition ${active ? "bg-[var(--text)] text-[var(--bg)]" : "text-muted shadow-[inset_0_0_0_1px_var(--line)] hover:bg-[var(--surface-sunk)] hover:text-[var(--text)]"}`;
  const icon = active ? <Check size={16} weight="bold" aria-hidden /> : <CaretRight size={16} aria-hidden />;
  return href ? <Link href={href} aria-label={label} className={cls} onClick={(e) => e.stopPropagation()}>{icon}</Link>
    : <button aria-label={label} className={cls} onClick={(e) => { e.stopPropagation(); onClick?.(); }}>{icon}</button>;
}

/** Asset cell: round icon, bold ticker, price (or subtitle) underneath. */
export function AssetCell({ t, title, sub, size = 38 }: { t?: Tile; title: ReactNode; sub?: ReactNode; size?: number }) {
  return (
    <span className="flex items-center gap-3">
      {t ? <MarketIcon t={t} size={size} /> : <span className="rounded-full" style={{ width: size, height: size, background: GOLD_GRAD }} />}
      <span className="min-w-0"><span className="block truncate font-medium tracking-tight">{title}</span>{sub != null && <span className="block truncate text-[13px] text-muted">{sub}</span>}</span>
    </span>
  );
}

/** Pill tabs (Supply / Withdraw / Borrow / Repay style). */
export function Tabs<T extends string>({ tabs, value, onChange, full = true }: { tabs: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; full?: boolean }) {
  return (
    <div className={`flex gap-2 ${full ? "" : "flex-wrap"}`}>
      {tabs.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)} aria-pressed={value === k}
          className={`${full ? "flex-1" : ""} h-10 rounded-full px-4 text-sm font-medium transition ${value === k ? "bg-[var(--text)] text-[var(--bg)]" : "text-muted shadow-[inset_0_0_0_1px_var(--line)] hover:text-text"}`}>{l}</button>
      ))}
    </div>
  );
}

/** Filter chips for a toolbar (dark pill when active). */
export function Chips<T extends string>({ items, value, onChange }: { items: readonly (readonly [T, ReactNode])[]; value: T; onChange: (v: T) => void }) {
  return (
    <>{items.map(([k, l]) => (
      <button key={k} onClick={() => onChange(k)} className={`h-9 rounded-full px-4 text-sm transition ${value === k ? "bg-[var(--text)] font-medium text-[var(--bg)]" : "text-muted shadow-[inset_0_0_0_1px_var(--line)] hover:text-[var(--text)]"}`}>{l}</button>
    ))}</>
  );
}

/** Action card shell (the right-hand panel). */
export function ActionCard({ children }: { children: ReactNode }) {
  return <div className="pf-card space-y-5 p-6">{children}</div>;
}

/** Big amount input with a token chip on the right and a $ value under it. */
export function AmountBox({ value, onChange, unit = "USDC", sub, t, max }: { value: number; onChange: (v: number) => void; unit?: string; sub?: ReactNode; t?: Tile; max?: number }) {
  return (
    <div className="rounded-2xl bg-[var(--bg)] px-5 py-4 shadow-[inset_0_0_0_1px_var(--line)]">
      <div className="flex items-center gap-3">
        <input type="number" min={0} max={max} value={Number.isFinite(value) && value !== 0 ? value : ""} placeholder="0"
          onChange={(e) => onChange(Math.max(0, Number(e.target.value)))} className="num w-full min-w-0 bg-transparent text-3xl font-normal tracking-[-0.02em] outline-none placeholder:text-[var(--text-2)]" />
        <span className="flex shrink-0 items-center gap-2 rounded-full bg-surface px-3 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--line)]">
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
        <button key={f} disabled={disabled} onClick={() => onPick(f)} className="h-8 rounded-full text-xs text-muted shadow-[inset_0_0_0_1px_var(--line)] transition hover:bg-[var(--surface-sunk)] hover:text-[var(--text)] disabled:opacity-40">{f === 1 ? "Max" : `${f * 100}%`}</button>
      ))}
    </div>
  );
}

/** Label/value lines; `boxed` draws the Health Factor-style panel. */
export function InfoRows({ rows, boxed }: { rows: { label: ReactNode; value: ReactNode; dot?: string; tone?: "up" | "down" }[]; boxed?: boolean }) {
  return (
    <dl className={`space-y-3 text-sm ${boxed ? "rounded-2xl bg-[var(--bg)] p-4" : ""}`}>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-2 text-muted">{r.dot && <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.dot }} />}{r.label}</dt>
          <dd className={`num font-medium ${r.tone === "up" ? "text-up" : r.tone === "down" ? "text-down" : ""}`}>{r.value}</dd>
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
    const card = el.closest<HTMLElement>("[data-wave-root], .pf-card, .card, .rounded-2xl, section") ?? el.parentElement!;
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

/** One-line, always-on "next print" strip: white surface, hairline border, a gold (perps) or pink (predict) dot. */
export function PrintBanner({ tone = "gold", children }: { tone?: "gold" | "pink"; children: ReactNode }) {
  return (
    <div role="status" className="flex items-center gap-2.5 overflow-hidden rounded-full border border-line bg-[var(--surface-raise)] px-4 py-2 text-[13px] text-[var(--text-2)]">
      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: tone === "gold" ? GOLD : PINK }} />
      <span className="truncate">{children}</span>
    </div>
  );
}
