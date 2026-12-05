"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { CLUSTER } from "@/chain";
import { useChain } from "@/lib/data";
import Faucet from "./Faucet";

// The wallet button reads window state, so render it only in the browser.
const WalletMultiButton = dynamic(() => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton), { ssr: false });

const LINKS = [
  { href: "/perps", label: "Housing Perps" },
  { href: "/", label: "City Map" },
  { href: "/events", label: "Prediction Markets" },
  { href: "/shield", label: "Owner Shield" },
  { href: "/arena", label: "Arena" },
  { href: "/council", label: "Oracle Council" },
  { href: "/numbers", label: "The Numbers" },
];

export default function Nav() {
  const path = usePathname();
  const chain = useChain();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
        <Link href="/" className="font-extrabold tracking-tight text-lg">
          <span className="text-gold">▦</span> BLOCKS
        </Link>
        <nav className="flex gap-1 overflow-x-auto text-sm">
          {LINKS.map((l) => {
            const on = l.href === "/" ? path === "/" : path.startsWith(l.href);
            return (
              <Link key={l.href} href={l.href}
                className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${on ? "bg-panel-2 text-text" : "text-muted hover:text-text"}`}>
                {l.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <span className="chip" title="Solana cluster this app reads from">
            <span className={`h-2 w-2 rounded-full ${chain.isSuccess ? "bg-up" : chain.isError ? "bg-down" : "bg-gold"}`} />
            {CLUSTER}
          </span>
          <Faucet />
          <WalletMultiButton />
        </div>
      </div>
    </header>
  );
}
