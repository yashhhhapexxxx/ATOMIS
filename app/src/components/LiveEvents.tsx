"use client";
// Live toasts for things that happen without a click: a new Zillow print on the chain, print markets resolving,
// and this wallet's bets being paid (or lost). The first load only records a baseline, so nothing old fires.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useChain, useTiles, usd, cityName } from "@/lib/data";
import { label, usePmMarkets } from "@/lib/pm";
import { useResults } from "@/lib/results";
import { useSigner } from "@/lib/wallet";

type Toast = { id: number; text: string; href?: string };
const MAX = 3, TTL_MS = 8_000;
const pct = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;

export default function LiveEvents() {
  const chain = useChain();
  const tiles = useTiles();
  const pm = usePmMarkets();
  const s = useSigner();
  const results = useResults(s?.owner);
  const onMarkets = usePathname().startsWith("/markets");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const push = (text: string, href?: string) => {
    const id = ++nextId.current;
    setToasts((t) => [...t, { id, text, href }].slice(-MAX));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), TTL_MS);
  };

  // 1. new prints: a feed's round went up
  const roundBase = useRef<Record<string, number> | null>(null);
  useEffect(() => {
    const feeds = chain.data?.feeds;
    if (!feeds) return;
    if (!roundBase.current) { roundBase.current = Object.fromEntries(Object.values(feeds).map((f) => [f.tile, f.round])); return; }
    for (const f of Object.values(feeds)) {
      const prev = roundBase.current[f.tile];
      if (prev === undefined || f.round <= prev) continue;
      roundBase.current[f.tile] = f.round;
      const t = tiles.data?.tiles.find((x) => x.id === f.tile);
      const h = f.history;
      const change = h.length >= 2 ? (h[h.length - 1].value / h[h.length - 2].value - 1) * 100 : null;
      const city = t ? cityName(t) : f.tile;
      push(`New print · ${city}${change == null ? "" : ` ${pct(change)}`} · round ${f.round}`, `/markets?m=${encodeURIComponent(f.tile)}`);
    }
  }, [chain.data, tiles.data]);

  // 2. print markets resolving: one grouped toast per refresh
  const resolvedBase = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!pm.data) return;
    const now = new Set(pm.data.filter((m) => m.resolved).map((m) => m.key));
    if (!resolvedBase.current) { resolvedBase.current = now; return; }
    const fresh = [...now].filter((k) => !resolvedBase.current!.has(k));
    resolvedBase.current = now;
    if (fresh.length) push(`${fresh.length} print market${fresh.length === 1 ? "" : "s"} resolved`, "/predict");
  }, [pm.data]);

  // 3. this wallet's bets paid out (or lost): a final row is one whose payout is no longer pending
  const paidBase = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!results.data) return;
    const final = results.data.filter((r) => !r.paying);
    const keys = new Set(final.map((r) => r.key));
    if (!paidBase.current) { paidBase.current = keys; return; }
    const fresh = final.filter((r) => !paidBase.current!.has(r.key));
    paidBase.current = keys;
    for (const r of fresh) {
      const m = r.market ? pm.data?.find((x) => x.key === r.market) : undefined;
      const name = r.kind === "parlay" ? "parlay" : `${label(tiles.data?.tiles.find((t) => t.id === m?.tileId), m?.tileId)} ${r.side}`;
      if (r.status === "lost") push(`Your ${name} bet lost · −${usd(r.cost, 2)}`, "/portfolio");
      else if (r.status === "void") push(`Your ${name} bet was voided · ${usd(r.payout, 2)} refunded`, "/portfolio");
      else push(`Your ${name} bet won · +${usd(r.payout, 2)} paid to your wallet`, "/portfolio");
    }
  }, [results.data]);

  if (toasts.length === 0) return null;
  return (
    <div aria-live="polite" className="fixed right-4 z-50 flex w-[320px] max-w-[calc(100vw-2rem)] flex-col gap-2" style={{ bottom: onMarkets ? 64 : 16 }}>
      {toasts.map((t) => {
        const body = <span className="text-sm font-semibold leading-snug">{t.text}</span>;
        return (
          <div key={t.id} role="status" className="rounded-xl border p-3 shadow-lg" style={{ background: "#ffffff", borderColor: "#e0b45c", color: "#2b2118" }}>
            {t.href ? <Link href={t.href} className="block" style={{ color: "#2b2118" }}>{body}</Link> : body}
          </div>
        );
      })}
    </div>
  );
}
