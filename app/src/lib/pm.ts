"use client";
import { useQuery } from "@tanstack/react-query";
import { fx, num, programs } from "@/chain";
import { leff, priceYes } from "@/chain/math";

export interface PmView {
  key: string; feed: string; vault: string; roundTarget: number; strikeBps: number; expiryTs: number; refValue: number;
  l: number; d: number; pYes: number; yesOut: number; noOut: number; volume: number;
  resolved: boolean; outcomeYes: boolean; resolvedValue: number; voided: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const usePmMarkets = () => useQuery({
  queryKey: ["pm"],
  refetchInterval: 15_000,
  retry: 1,
  queryFn: async () => {
    const now = Date.now() / 1000;
    const all = (await programs().predict.account.pmMarket.all()) as any[];
    return all.map(({ publicKey, account: m }): PmView => {
      const l = num(m.l), d = Number(m.d);
      return {
        key: publicKey.toBase58(), feed: m.feed.toBase58(), vault: m.vault.toBase58(), roundTarget: num(m.roundTarget),
        strikeBps: num(m.strikeBps), expiryTs: num(m.expiryTs), refValue: fx(m.refValue), l, d,
        pYes: m.resolved ? (m.outcomeYes ? 1 : 0) : priceYes(d, leff(l, num(m.expiryTs) - now)),
        yesOut: fx(m.yesOut), noOut: fx(m.noOut), volume: fx(m.volume),
        resolved: m.resolved, outcomeYes: m.outcomeYes, resolvedValue: fx(m.resolvedValue), voided: !!m.voided,
      };
    });
  },
});
/* eslint-enable @typescript-eslint/no-explicit-any */

export const question = (m: PmView, city: string) =>
  m.strikeBps === 0 ? `Will ${city} be up at all in the next print?` : `Will ${city} rise ≥ ${(m.strikeBps / 100).toFixed(2)}% in the next print?`;
