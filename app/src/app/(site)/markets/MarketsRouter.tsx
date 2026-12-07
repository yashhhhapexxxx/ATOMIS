"use client";
import { useSearchParams } from "next/navigation";
import MarketsList from "./MarketsList";
import MarketsTerminal from "./MarketsTerminal";

/** /markets lists every market; /markets?m=<ID> opens that market's trading terminal. */
export default function MarketsRouter() {
  return useSearchParams().get("m") ? <MarketsTerminal /> : <MarketsList />;
}
