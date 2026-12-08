"use client";
// Opening scene, scroll-driven while the stage stays pinned:
//   1. headline over a sunset sky, the city sits low behind a cloud bank
//   2. headline dissolves, the city rises
//   3. the city turns into the Atomis mark: outline first, then the photo fills the letters
//   4. clouds rise and swallow the scene, landing on the page colour so the story continues below
// Motion studied from findrealestate.com's hero; redrawn with Atomis assets, type and colours.
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "framer-motion";
import { LOGO_PATH } from "@/components/Logo";

const CITY = "/hero/skyline-brickell.jpg"; // Brickell, Miami, daylight
const FILL = "/hero/city-fill.jpg";        // poster for the drone clip
const CLIP = "/hero/letters.mp4";         // drone flight over Miami, plays inside the letters

// Scroll progress breakpoints (0 = top of the hero, 1 = clouds fully cover the stage).
// Strict order: the city is fully gone (0.40) before any part of the logo appears (0.42).
const T = {
  headOut: [0, 0.14],
  cityRise: [0, 0.3],
  cityOut: [0.28, 0.4],
  logoIn: [0.42, 0.54],
  fillIn: [0.5, 0.64],
  tagIn: [0.6, 0.68],
  backClouds: [0.66, 0.96],
  frontClouds: [0.7, 1],
  logoOut: [0.78, 0.96],
};

function useR(p: MotionValue<number>, r: number[], out: (number | string)[]) {
  return useTransform(p, r, out);
}

export default function CloudHero() {
  const shell = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  // Wheel input is already eased by SmoothScroll (Lenis), so the scene maps scroll 1:1.
  const { scrollYProgress: p } = useScroll({ target: shell, offset: ["start start", "end end"] });

  const headO = useR(p, T.headOut, [1, 0]);
  const headY = useR(p, T.headOut, [0, -40]);
  const headB = useTransform(useR(p, T.headOut, [0, 10]), (b) => `blur(${b}px)`);
  const cityY = useR(p, [T.cityRise[0], T.cityRise[1], T.cityOut[1]], ["45%", "4%", "-4%"]);
  const cityS = useR(p, T.cityRise, [1, 1.06]);
  const cityO = useR(p, T.cityOut, [1, 0]);
  const cityB = useTransform(useR(p, T.cityOut, [0, 8]), (b) => `blur(${b}px)`);
  const logoO = useR(p, T.logoIn, [0, 1]);
  const logoS = useR(p, T.logoIn, [0.94, 1]);
  const fillO = useR(p, T.fillIn, [0, 1]);
  const tagO = useR(p, T.tagIn, [0, 1]);
  const logoY = useR(p, T.logoOut, [0, -80]);
  const logoBlur = useTransform(useR(p, T.logoOut, [0, 6]), (b) => `blur(${b}px)`);
  const backY = useR(p, T.backClouds, ["48%", "-30%"]);
  const frontY = useR(p, T.frontClouds, ["87%", "0%"]);
  const hintO = useR(p, [0, 0.05], [1, 0]);

  if (reduce) {
    return (
      <section className="hero-stage hero-static">
        <div className="hero-sky" />
        <img src={CITY} alt="" className="hero-city" style={{ transform: "translateY(4%)" }} />
        <Headline />
      </section>
    );
  }

  return (
    <div ref={shell} className="hero-shell">
      <section className="hero-stage" aria-label="Atomis Markets">
        <div className="hero-sky" />

        <motion.div className="hero-head-wrap" style={{ opacity: headO, y: headY, filter: headB }}>
          <Headline />
        </motion.div>

        <motion.img src={CITY} alt="" className="hero-city" style={{ y: cityY, scale: cityS, opacity: cityO, filter: cityB }} />

        <motion.div className="hero-logo" style={{ y: logoY, filter: logoBlur, opacity: logoO, scale: logoS }} aria-hidden="true">
          <svg viewBox="0 0 1000 600" className="hero-logo-svg">
            <defs>
              <mask id="atomis-mask">
                <rect width="1000" height="600" fill="black" />
                <g transform="translate(345 20) scale(0.755)"><path d={LOGO_PATH} fill="white" /></g>
                <text x="500" y="520" textAnchor="middle" className="hero-logo-word" fill="white">Atomis</text>
              </mask>
            </defs>
            <g className="hero-logo-outline">
              <g transform="translate(345 20) scale(0.755)"><path d={LOGO_PATH} vectorEffect="non-scaling-stroke" /></g>
              <text x="500" y="520" textAnchor="middle" className="hero-logo-word">Atomis</text>
            </g>
            <motion.foreignObject width="1000" height="600" mask="url(#atomis-mask)" style={{ opacity: fillO }}>
              <video src={CLIP} poster={FILL} autoPlay muted loop playsInline preload="auto" className="hero-logo-video" />
            </motion.foreignObject>
          </svg>
          <motion.p className="hero-tag" style={{ opacity: tagO }}>Housing markets that pay rent</motion.p>
        </motion.div>

        <motion.div className="hero-clouds hero-clouds-back" style={{ y: backY }} />
        <motion.div className="hero-clouds hero-clouds-front" style={{ y: frontY }} />

        <motion.div className="hero-hint" style={{ opacity: hintO }} aria-hidden="true">Scroll</motion.div>
      </section>
    </div>
  );
}

function Headline() {
  return (
    <div className="hero-head">
      <h1>Own the street without buying the building</h1>
      <p>Trade US home prices on Solana. Go long from $1 and earn the city&apos;s rent while you hold.</p>
      <div className="hero-ctas">
        <Link href="/markets?m=MIAMI-HOME" className="btn hero-cta-primary hero-cta-lg">Start trading <ArrowRight size={18} aria-hidden /></Link>
      </div>
    </div>
  );
}
