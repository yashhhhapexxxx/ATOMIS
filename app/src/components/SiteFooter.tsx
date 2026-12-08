"use client";
// Site footer, in normal page flow (no curtain reveal). Frosted top: brand, short line, links in columns,
// then a quiet bottom row. Fine print sits behind ⓘ. The big wordmark closes the page and rises into place.
import Link from "next/link";
import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { GithubLogo } from "@phosphor-icons/react";
import FooterWordmark from "./FooterWordmark";
import InfoDot from "./InfoDot";
import Logo from "./Logo";

const REPO = "https://github.com/yashhhhapexxxx/ATOMIS";
const DESIGNER = "https://github.com/Ashutoshkr-singh";
const COLS: { title: string; links: [string, string][] }[] = [
  { title: "Trade", links: [["Housing perps", "/markets"], ["Prediction markets", "/predict"], ["Portfolio", "/portfolio"]] },
  { title: "Earn and protect", links: [["Provide liquidity", "/earn"], ["Owner Shield", "/shield"]] },
  { title: "Trust", links: [["Price oracle", "/council"], ["Research and data", "/numbers"], ["Source code", REPO]] },
];

export default function SiteFooter({ bottomGap = 0 }: { bottomGap?: number }) {
  const mark = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: mark, offset: ["start end", "end end"] });
  const opacity = useTransform(scrollYProgress, [0, 0.7], reduce ? [1, 1] : [0, 1]);
  const y = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [60, 0]);

  return (
    <footer className="footer" style={{ paddingBottom: bottomGap }}>
      <div className="footer-glow" aria-hidden="true" />
      <div className="footer-in">
        <div className="footer-glass">
          <div className="footer-top">
            <div className="footer-brand">
              <Link href="/" className="footer-logo" aria-label="Atomis home">
                <Logo size={24} />
                <span className="serif">Atomis</span>
              </Link>
              <p>Own the street without buying the building. Housing perps that pay rent, on Solana.</p>
              <a href={REPO} target="_blank" rel="noreferrer" className="footer-social" aria-label="Source code on GitHub">
                <GithubLogo size={18} weight="bold" />
              </a>
            </div>
            {COLS.map((c) => (
              <nav key={c.title} aria-label={c.title}>
                <h2>{c.title}</h2>
                <ul>
                  {c.links.map(([label, href]) => (
                    <li key={href}>
                      {href.startsWith("http") ? <a href={href} target="_blank" rel="noreferrer">{label}</a> : <Link href={href}>{label}</Link>}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
          <div className="footer-bottom">
            <p>
              © 2026 Atomis Markets{" "}
              <InfoDot label="Data and demo notes">
                Prices from Zillow Research, Realtor.com, FHFA and Case-Shiller via FRED. Each value is stored with its source hash.
                <br />Demo USDC on devnet. Simulated feeds and bot trades are labelled.
              </InfoDot>
            </p>
            <p>Designed by <a href={DESIGNER} target="_blank" rel="noreferrer">Ashutosh Kumar Singh</a></p>
          </div>
        </div>

        <motion.div ref={mark} style={{ opacity, y }}>
          <FooterWordmark />
        </motion.div>
      </div>
    </footer>
  );
}
