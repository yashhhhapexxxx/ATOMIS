"use client";
// Real data from the indexer (copied to /public/data by `npm run sync`) + live chain accounts.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fx, num, programs, tileIdOf } from "@/chain";
import { fundingRate, markPrice } from "@/chain/math";
import { poll } from "@/lib/poll";

export interface Source { url: string; file: string; sha256: string; fetched_at: number; attribution: string }
export interface Tile {
  id: string; name: string; kind: "home" | "rent" | "restaurant" | "stay" | "macro" | "simulated"; unit: string; as_of: string;
  level: number; value: number; mom_pct: number | null; yoy_pct: number | null; yield_bps: number | null;
  size_rank?: number | null; max_move_bps?: number; zillow_level?: number; listings?: number; demand_proxy_pct?: number; note?: string;
  source: Record<string, Source>;
  oracle?: {
    values: number[]; sources: string[]; shas: string[]; independent_sources: number; consensus: number;
    trends: Record<string, { period: string; yoy_pct: number }>;
  };
}
export interface HistPoint { d: string; v: number; yield_bps?: number | null }
export interface AppConfig { usdcMint: string | null; bots: string[] }

// Synced files are re-read every minute (no-store), so a re-sync shows up without a reload.
export const useTiles = () => useQuery({
  queryKey: ["tiles"],
  refetchInterval: poll(60_000),
  queryFn: async () => (await (await fetch("/data/tiles.json", { cache: "no-store" })).json()) as { generated_at: number; tiles: Tile[] },
});
export const useHistoryFile = (id: string) => useQuery({
  queryKey: ["history", id],
  refetchInterval: poll(60_000),
  queryFn: async () => (await (await fetch(`/data/history/${id}.json`, { cache: "no-store" })).json()) as HistPoint[],
});
export const useConfig = () => useQuery({
  queryKey: ["config"],
  queryFn: async () => (await (await fetch("/data/config.json")).json()) as AppConfig,
  staleTime: Infinity,
});

/** Appends the on-chain print when the chain is ahead of the synced history file. */
export function mergeLive(h: HistPoint[] | undefined, f: LiveFeed | undefined): HistPoint[] | undefined {
  if (!h || !f || f.round === 0 || !f.value) return h;
  const last = h[h.length - 1];
  if (last && Math.abs(f.value / last.v - 1) < 1e-6) return h;      // already in the file
  const d = new Date(f.asOf * 1000).toISOString().slice(0, 10);
  if (last && d <= last.d) return h;                                   // file is newer than the chain
  return [...h, { d, v: f.value }];
}

/** Display name without the state suffix noise: "Dallas, TX homes" -> "Dallas, TX". */
export const cityName = (t: Tile) => t.name.replace(/ homes$| rents$/, "");
export const stateOf = (t: Tile) => (t.name.match(/, ([A-Z]{2})/)?.[1] ?? "US");

// ---------- live chain state ----------
export interface LiveMarket {
  tile: string; market: string; feed: string; vault: string;
  index: number; mark: number; yieldBps: number; round: number; paused: boolean; asOf: number;
  oiLong: number; oiShort: number; cap: number; maxLev: number; maxLevReason: string;
  fundingPerPeriod: number; longApr: number; intervalSecs: number; usdcRateBps: number; lastFundingTs: number;
}
export interface LiveFeed { tile: string; feed: string; value: number; yieldBps: number; round: number; paused: boolean; asOf: number; history: { round: number; value: number }[] }

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Highest leverage the program accepts right now, and the plain reason it is that low. The base max, the
 *  shield's synced cap and the volatility margin are the three limits; the lowest one wins. Until a market
 *  has 3 monthly observations its volatility is unknown and the program assumes the maximum (vol_max), so the
 *  initial margin is 2x maintenance. Mirrors blocks_perps. */
export function levLimit(m: any): { max: number; reason: string } {
  const base = num(m.params.maxLeverage);
  const cap = num(m.leverageCap ?? base);
  const volMaxBps = num(m.params.volMaxBps ?? 2500);
  const known = num(m.volCount ?? 0) >= 3;
  const byMargin = Math.floor(10_000 / (2 * volMaxBps));
  const max = Math.max(1, Math.min(base, cap, byMargin));
  const reason = max === byMargin && byMargin < Math.min(base, cap)
    ? (known ? "volatility limit: this market's recent moves cap leverage" : "volatility limit: fewer than 3 monthly prints, so the margin assumes maximum volatility")
    : max === cap && cap < base ? "risk cap set by the shield" : "market maximum";
  return { max, reason };
}
export function effectiveMaxLev(m: any): number {
  return levLimit(m).max;
}

export const useChain = () => useQuery({
  queryKey: ["chain"],
  refetchInterval: poll(15_000),
  retry: 1,
  queryFn: async () => {
    const p = programs();
    const [feeds, markets] = await Promise.all([p.oracle.account.feed.all(), p.perps.account.market.all()]);
    const feedByKey = new Map<string, LiveFeed>();
    for (const { publicKey, account: f } of feeds as any[]) {
      feedByKey.set(publicKey.toBase58(), {
        tile: tileIdOf(f.id), feed: publicKey.toBase58(), value: fx(f.value), yieldBps: num(f.yieldBps),
        round: num(f.round), paused: f.paused, asOf: num(f.asOf),
        history: (f.history as any[]).filter((h) => num(h.round) > 0).map((h) => ({ round: num(h.round), value: fx(h.value) }))
          .sort((a, b) => a.round - b.round),
      });
    }
    const live: Record<string, LiveMarket> = {};
    for (const { publicKey, account: m } of markets as any[]) {
      const f = feedByKey.get(m.feed.toBase58());
      if (!f) continue;
      const oiLong = fx(m.oiLong), oiShort = fx(m.oiShort);
      const mark = markPrice(f.value, oiLong, oiShort, num(m.params.skewPremiumBps));
      const fr = fundingRate({
        index: f.value, mark, kappaBps: num(m.params.kappaBps), iotaBps: num(m.params.iotaBps), gammaBps: num(m.params.gammaBps),
        yieldBps: f.yieldBps, usdcRateBps: num(m.params.usdcRateBps), intervalSecs: num(m.params.fundingIntervalSecs),
      });
      live[f.tile] = {
        tile: f.tile, market: publicKey.toBase58(), feed: f.feed, vault: m.vault.toBase58(),
        index: f.value, mark, yieldBps: f.yieldBps, round: f.round, paused: f.paused, asOf: f.asOf,
        oiLong, oiShort, cap: fx(m.params.oiCapSide), maxLev: levLimit(m).max, maxLevReason: levLimit(m).reason,
        fundingPerPeriod: fr.perPeriod, longApr: fr.annualLongReceives, intervalSecs: num(m.params.fundingIntervalSecs),
        usdcRateBps: num(m.params.usdcRateBps), lastFundingTs: num(m.lastFundingTs),
      };
    }
    return { live, feeds: Object.fromEntries([...feedByKey.values()].map((f) => [f.tile, f])) as Record<string, LiveFeed> };
  },
});
/* eslint-enable @typescript-eslint/no-explicit-any */

/** History for one tile: the synced file plus the on-chain print when the chain is ahead of it. */
export function useHistory(id: string) {
  const file = useHistoryFile(id);
  const chain = useChain();
  const data = useMemo(() => mergeLive(file.data, chain.data?.feeds[id]), [file.data, chain.data, id]);
  return { ...file, data };
}

// ---------- formatting ----------
export const usd = (v: number, d = 0) => v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: d, minimumFractionDigits: d });
export const pct = (v: number | null | undefined, d = 2) => (v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(d)}%`);
export const bps = (b: number | null | undefined) => (b == null ? "–" : `${(b / 100).toFixed(2)}%`);
export const compact = (v: number) => v.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
export const fmtLevel = (t: Tile, v = t.level) => (t.unit === "USD" ? usd(v) : `${v.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${t.unit}`);
