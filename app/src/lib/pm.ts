"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fx, num, programs, tileIdOf } from "@/chain";
import { leff, priceYes } from "@/chain/math";
import { cityName, usd, type Tile } from "@/lib/data";
import { poll } from "@/lib/poll";

export interface PmView {
  key: string; feed: string; vault: string; roundTarget: number; strikeBps: number; expiryTs: number; refValue: number;
  l: number; d: number; pYes: number; yesOut: number; noOut: number; volume: number;
  resolved: boolean; outcomeYes: boolean; resolvedValue: number; voided: boolean;
  /** the oracle feed's latest round; undefined if the feed could not be read */
  feedRound?: number;
  /** the tile id stored on the oracle feed (e.g. "MIAMI-HOME"); used as the name when the tile list has no match */
  tileId?: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const usePmMarkets = () => useQuery({
  queryKey: ["pm"],
  refetchInterval: poll(15_000),
  retry: 1,
  queryFn: async () => {
    const now = Date.now() / 1000;
    const all = (await programs().predict.account.pmMarket.all()) as any[];
    // the oracle's current round per feed: once it reaches a market's round the print is out and trading stops
    const rounds = new Map<string, number>();
    const tileIds = new Map<string, string>();
    try {
      for (const f of (await programs().oracle.account.feed.all()) as any[]) {
        rounds.set(f.publicKey.toBase58(), num(f.account.round));
        tileIds.set(f.publicKey.toBase58(), tileIdOf(f.account.id));
      }
    } catch { /* feeds unreadable: markets still list, the program still enforces the rule */ }
    return all.map(({ publicKey, account: m }): PmView => {
      const l = num(m.l), d = Number(m.d);
      return {
        key: publicKey.toBase58(), feed: m.feed.toBase58(), vault: m.vault.toBase58(), roundTarget: num(m.roundTarget),
        strikeBps: num(m.strikeBps), expiryTs: num(m.expiryTs), refValue: fx(m.refValue), l, d,
        pYes: m.resolved ? (m.outcomeYes ? 1 : 0) : priceYes(d, leff(l, num(m.expiryTs) - now)),
        yesOut: fx(m.yesOut), noOut: fx(m.noOut), volume: fx(m.volume),
        resolved: m.resolved, outcomeYes: m.outcomeYes, resolvedValue: fx(m.resolvedValue), voided: !!m.voided,
        feedRound: rounds.get(m.feed.toBase58()),
        tileId: tileIds.get(m.feed.toBase58()),
      };
    });
  },
});
/* eslint-enable @typescript-eslint/no-explicit-any */

export const question = (m: PmView, city: string) =>
  m.strikeBps === 0 ? `Will ${city} be up at all in the next print?` : `Will ${city} rise ≥ ${(m.strikeBps / 100).toFixed(2)}% in the next print?`;

export const isOther = (t?: Tile) => !!t && (t.kind === "macro" || t.id === "US-DINING");
/** Short name for a market. Without a matching tile it falls back to the feed's tile id, never a generic word. */
export const label = (t?: Tile, tileId?: string) => (!t ? (tileId || "Market") : isOther(t) ? t.name.replace(/ \(CPI\)$/, "") : cityName(t).replace(/,.*$/, ""));
export const category = (t?: Tile) => (isOther(t) ? "Real-World" : t?.kind === "rent" ? "Rents" : "Housing");
export const cents = (p: number) => `${(p * 100).toFixed(1)}¢`;

/** Time left until expiry, or "awaiting print" once the print date has passed. */
export const left = (s: number) => (s <= 0 ? "awaiting print" : s > 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`);

export function useNow() {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => { const i = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(i); }, []);
  return now;
}

/** Reference value formatted in the tile's unit. */
export const fmtRef = (m: PmView, t?: Tile) =>
  !t || t.unit === "USD" ? usd(m.refValue, 2) : `${m.refValue.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${t.unit}`;

/** Trading closes at expiryTs. The print is published RELEASE_BUFFER_DAYS later (Zillow's release is the 16th,
 *  trading closes on the 14th; keepers/src/keepers.ts uses the same buffer). */
const RELEASE_BUFFER_DAYS = 2;
const fmtDay = (ts: number) => new Date(ts * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export const closeDate = (m: PmView) => fmtDay(m.expiryTs);
export const releaseDate = (m: PmView) => fmtDay(m.expiryTs + RELEASE_BUFFER_DAYS * 86400);

export type PmStatus = "LIVE" | "CLOSED" | "VOIDED" | "RESOLVED YES" | "RESOLVED NO";
/** The print for this market is already out (the feed reached its round) but the market is not resolved yet. */
export const printOut = (m: PmView) => !m.resolved && m.feedRound !== undefined && m.feedRound >= m.roundTarget;

export function pmStatus(m: PmView, now: number): PmStatus {
  if (m.resolved) return m.voided ? "VOIDED" : m.outcomeYes ? "RESOLVED YES" : "RESOLVED NO";
  return m.expiryTs <= now || printOut(m) ? "CLOSED" : "LIVE";
}

/** Plain-language rules for a market: what it resolves on, the threshold, the source and the release date. */
export function describe(m: PmView, t?: Tile) {
  const metro = t ? cityName(t) : "the selected metro";
  const isHousing = t?.kind === "home" || t?.kind === "rent";
  const metric = t?.kind === "rent" ? "Zillow Observed Rent Index (ZORI)" : t?.kind === "home" ? "Zillow Home Value Index (ZHVI)" : t ? t.name : "published index";
  const rule = m.strikeBps === 0
    ? `YES if the next monthly print is higher than the reference value of ${fmtRef(m, t)}.`
    : `YES if the next monthly print is at least ${(m.strikeBps / 100).toFixed(2)}% above the reference value of ${fmtRef(m, t)}.`;
  const source = isHousing
    ? `Source: ${t?.kind === "rent" ? "Zillow ZORI" : "Zillow ZHVI"} via the 3-source council oracle`
    : `Source: ${t?.name ?? "published index"} via the 3-source council oracle`;
  return [
    `What it resolves on: the ${metric} for ${metro}, round ${m.roundTarget} (the next monthly print).`,
    `Threshold: ${rule}`,
    `Trading closes ${closeDate(m)}. Zillow releases the print on ${releaseDate(m)}, and the 3-of-5 council publishes it on-chain on or after that date.`,
    source,
    "If no print arrives, the market is voided and every share redeems at $0.50.",
  ];
}

/** pm-AMM YES price as a function of the pool position x (USDC shares), from -3L to +3L around the pool's centre. */
export function priceCurve(m: PmView, le: number, n = 96) {
  const span = 3 * m.l;
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = -span + (2 * span * i) / n;
    return { x, p: priceYes(x, le) };
  });
}
