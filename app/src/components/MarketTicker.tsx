"use client";
// The price ticker only belongs where you trade: /markets (old /perps and /tile links redirect there).
// Elsewhere it is noise and covers the page bottom, so both the ticker and the footer gap it needs go away.
import { usePathname } from "next/navigation";
import SiteFooter from "./SiteFooter";
import { Ticker } from "./kit";

export default function FooterAndTicker() {
  const onMarkets = usePathname().startsWith("/markets");
  return (
    <>
      <SiteFooter bottomGap={onMarkets ? 48 : 0} />
      {onMarkets && <Ticker />}
    </>
  );
}
