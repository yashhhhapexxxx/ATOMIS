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
  { href: "/markets", label: "Markets" },
  { href: "/predict", label: "Predict" },
  { href: "/earn", label: "Earn" },
  { href: "/shield", label: "Shield" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/council", label: "Oracle" },
  { href: "/numbers", label: "Research" },
];

export default function Nav() {
  const path = usePathname();
  const chain = useChain();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/80 backdrop-blur-xl">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-[72px] flex items-center gap-4">
        <Link href="/" className="font-extrabold tracking-tight text-lg shrink-0">
          <span className="inline-grid place-items-center w-8 h-8 rounded-full text-[#2b2118] mr-2" style={{ background: "linear-gradient(120deg,#e0b45c 0%,#d6a27c 60%,#e8aab6 100%)" }}>A</span>Atomis
        </Link>
        <nav className="flex gap-1 overflow-x-auto text-sm">
          {LINKS.map((l) => {
            const on = l.href === "/" ? path === "/" : path.startsWith(l.href);
            return (
              <Link key={l.href} href={l.href}
                className={`px-3 py-2 rounded-lg whitespace-nowrap transition-colors ${on ? "text-text font-semibold shadow-[inset_0_-2px_0_#af8e5b] rounded-none" : "text-muted hover:text-text"}`}>
                {l.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <span className="chip hidden sm:inline-flex" title="Solana cluster this app reads from">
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
