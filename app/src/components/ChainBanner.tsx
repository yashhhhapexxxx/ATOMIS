"use client";
// When the Solana programs can't be read, every live number on the app pages is empty. Say so once,
// at the top, instead of letting each page look broken. Published data (prices, history, research)
// still loads from the data files, so the banner only speaks about live, on-chain parts.
import { CLUSTER } from "@/chain";
import { useChain } from "@/lib/data";

export default function ChainBanner() {
  const chain = useChain();
  if (!chain.isError) return null;
  return (
    <div className="chain-banner" role="status">
      <span className="chain-banner-dot" aria-hidden />
      Live on-chain data is offline: the Atomis programs can&apos;t be reached on <b>{CLUSTER}</b>. Prices and history below come from the published data files.
    </div>
  );
}
