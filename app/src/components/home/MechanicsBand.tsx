"use client";
// H6 · Liquidity. Says plainly what the thing is (no market makers, always a price), then four big cards
// that slide sideways like the problem row. Each card has a live scene you can play with; detail sits behind ⓘ.
import { motion, useReducedMotion } from "framer-motion";
import InfoDot from "../InfoDot";
import PinnedRow, { enter } from "./PinnedRow";
import SceneCanvas from "./SceneCanvas";
import { amm, cap, pool, skew } from "./mechanics/scenes";
import type { Scene } from "./problem/scenes";

const CARDS: { title: string; line: string; info: React.ReactNode; scene: Scene; tone: string }[] = [
  { title: "The pool is the counterparty", line: "An LP pool takes the other side of every perp.", scene: pool, tone: "light",
    info: <><b>216 pools</b>: $500k for the top 20 metros and the US, $100k for every other market.</> },
  { title: "The smaller side trades free", line: "The crowded side pays 5 bps. The smaller side pays nothing.", scene: skew, tone: "blue",
    info: <>The crowded side also pays a <b>skew premium</b>, up to ~11%/yr, into the pool.</> },
  { title: "Every print market has a price", line: "An AMM quotes each prediction market from its first block.", scene: amm, tone: "dark",
    info: <>Priced by <b>$PREDICT&apos;s pm-AMM</b>, built for outcome tokens on Solana. Liquidity scales with √(time left), so LPs face even risk.</> },
  { title: "Risk is capped", line: "Open interest can never exceed 2× the pool.", scene: cap, tone: "answer",
    info: <>Plus <b>side caps</b>, a 7-day LP lockup and a 5% oracle pause.</> },
];

export default function MechanicsBand() {
  const reduce = !!useReducedMotion();
  return (
    <PinnedRow titleId="mechanics-title" className="mk-section"
      head={<>
        <h2 id="mechanics-title" className="pcards-h2">Liquidity</h2>
        <p className="pcards-lead">
          No market makers needed. Every market always has a price.{" "}
          <InfoDot label="Why this matters">CME&apos;s housing futures died waiting for market makers: open interest peaked at <b>$109M in 2007</b> and faded (Shiller).</InfoDot>
        </p>
        <p className="pcards-sub">A shared pool takes the other side of every trade, so you can always get in or out.</p>
      </>}>
      {CARDS.map((k, i) => (
        <motion.li key={k.title} className={`pcard pcard-${k.tone}`} {...enter(i, reduce)}>
          <div className="pcard-copy">
            <div className="mk-row">
              <h3 className="pcard-title">{k.title}</h3>
              <InfoDot label={`More about: ${k.title}`} align="right">{k.info}</InfoDot>
            </div>
            <p className="pcard-body">{k.line}</p>
          </div>
          <SceneCanvas scene={k.scene} />
        </motion.li>
      ))}
    </PinnedRow>
  );
}
