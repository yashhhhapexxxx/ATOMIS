"use client";
// "Next print" strips for the market pages. Dates: Zillow's release from lib/print.ts, trading close from the
// prediction market's own on-chain expiry_ts; both shown in the user's local time.
import { PrintBanner } from "@/components/kit";
import { closeDate, releaseDate, useNow, type PmView } from "@/lib/pm";
import { localDay, zillowPrintTs } from "@/lib/print";

/** /markets and the perp terminal. */
export function PerpPrintBanner() {
  const next = zillowPrintTs(useNow());
  return <PrintBanner tone="gold">Next Zillow print: {localDay(next)} · marks and funding update when it lands. Perps trade 24/7.</PrintBanner>;
}

/** /predict and a prediction market page: `m` is the market whose close and print are shown. */
export function PmPrintBanner({ m, now }: { m?: PmView; now: number }) {
  if (!m) return <PrintBanner tone="pink">No market open for trading · next Zillow release {localDay(zillowPrintTs(now))}</PrintBanner>;
  const closed = m.expiryTs <= now;
  return <PrintBanner tone="pink">Trading {closed ? "closed" : "closes"} {closeDate(m)} · Result from Zillow&apos;s {releaseDate(m)} release</PrintBanner>;
}
