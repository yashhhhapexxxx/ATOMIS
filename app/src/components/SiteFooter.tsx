"use client";
// Curtain footer: it sits fixed under the page, and the page slides up to reveal it.
// The wordmark rises into place as the footer is revealed (no blur: blurring a big canvas while
// scrolling read as a liquid wobble).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import FooterWordmark from "./FooterWordmark";
import Logo from "./Logo";

const COLS: { title: string; links: [string, string][] }[] = [
  { title: "Trade", links: [["Housing perps", "/markets"], ["Prediction markets", "/predict"], ["Portfolio", "/portfolio"]] },
  { title: "Earn and protect", links: [["Provide liquidity", "/earn"], ["Owner Shield", "/shield"]] },
  { title: "Trust", links: [["Price oracle", "/council"], ["Research and data", "/numbers"], ["Source code", "https://github.com/yashhhhapexxxx/LARP"]] },
];

export default function SiteFooter({ bottomGap = 0 }: { bottomGap?: number }) {
  const curtain = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLElement>(null);
  const [h, setH] = useState(0);
  const reduce = useReducedMotion();

  useEffect(() => {
    const ro = new ResizeObserver(() => setH(inner.current?.offsetHeight ?? 0));
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, []);

  const { scrollYProgress } = useScroll({ target: curtain, offset: ["start end", "end end"] });
  const opacity = useTransform(scrollYProgress, [0.3, 0.9], reduce ? [1, 1] : [0, 1]);
  const y = useTransform(scrollYProgress, [0.3, 1], reduce ? [0, 0] : [48, 0]);

  return (
    <div ref={curtain} className="footer-curtain" style={h ? { height: h } : undefined}>
      <footer ref={inner} className="footer" style={{ paddingBottom: bottomGap }}>
        <div className="footer-in">
          <div className="footer-top">
            <div className="footer-brand">
              <Link href="/" className="flex items-center gap-2" aria-label="Atomis home">
                <Logo size={22} />
                <span className="serif text-[22px] leading-none">Atomis</span>
              </Link>
              <p>Own the street without buying the building. Housing perps that pay rent, on Solana.</p>
            </div>
            {COLS.map((c) => (
              <nav key={c.title} aria-label={c.title}>
                <h2>{c.title}</h2>
                <ul>
                  {c.links.map(([label, href]) => (
                    <li key={href}>
                      {href.startsWith("http")
                        ? <a href={href} target="_blank" rel="noreferrer">{label}</a>
                        : <Link href={href}>{label}</Link>}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>

          <motion.div style={{ opacity, y }}>
            <FooterWordmark />
          </motion.div>

          <div className="footer-bottom">
            <p>Prices from Zillow Research, Realtor.com, FHFA and Case-Shiller via FRED. Each value is stored with its source hash.</p>
            <p>Demo USDC on devnet. Simulated feeds and bot trades are labelled. © 2026 Atomis Markets</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
