"use client";

import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import s from "./how/how.module.css";
import InfoDot from "../InfoDot";

const EASE = [0.22, 1, 0.36, 1] as const;

const STEPS = [
  {
    tag: "Deposit",
    title: "Open a position",
    body: "Deposit USDC and go long or short a city with up to 5× leverage, positions from $1.",
    info: "",
    art: "plates",
  },
  {
    tag: "Hold",
    title: "Hold & earn twice",
    body: "Funding pays longs the city’s rent yield every 8 hours.",
    info: "Median 5.87% gross. Each data release opens prediction markets on the next print.",
    art: "cubes",
  },
  {
    tag: "Exit",
    title: "Close anytime",
    body: "Trade 24/7 with no expiry. Homeowners can flip it: one click shorts their city to hedge their home.",
    info: "An attestor verifies ownership, and only a value range goes on-chain, never the price.",
    art: "coins",
  },
] as const;

function Plates() {
  const tilts = [-16, -8, 0, 8];
  return (
    <div className={s.fan}>
      {tilts.map((r, i) => (
        <div
          key={r}
          className={`${s.plate} ${i === tilts.length - 1 ? s.plateGold : ""}`}
          style={{ transform: `rotate(${r}deg) translateZ(${i * 10}px)` }}
        >
          {i === tilts.length - 1 && (
            <>
              <span className={s.plateChip} />
              <span className={s.plateLabel}>MIAMI</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function Cube({ x, y }: { x: number; y: number }) {
  return (
    <div className={s.cube} style={{ left: x, top: y }}>
      <div className={`${s.face} ${s.side}`} />
      <div className={`${s.face} ${s.front}`} />
      <div className={`${s.face} ${s.top}`} />
    </div>
  );
}

function Cubes() {
  return (
    <div className={s.cubes}>
      <div className={s.glow} />
      <Cube x={18} y={92} />
      <Cube x={82} y={92} />
      <Cube x={50} y={30} />
    </div>
  );
}

function Coins() {
  const n = 9;
  const coins = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + Math.PI / 2;
    return { x: 110 + Math.cos(a) * 78 - 29, y: 58 + Math.sin(a) * 34 - 11, gold: i === 0 };
  }).sort((a, b) => a.y - b.y);
  return (
    <div className={s.coins}>
      {coins.map((c, i) => (
        <div key={i} className={`${s.coin} ${c.gold ? s.coinGold : ""}`} style={{ left: c.x, top: c.y }} />
      ))}
    </div>
  );
}

function Art({ kind, delay }: { kind: (typeof STEPS)[number]["art"]; delay: number }) {
  return (
    <div className={s.stage} aria-hidden>
      <div className={s.shadow} style={{ animationDelay: `${delay}s` }} />
      <div className={s.float} style={{ animationDelay: `${delay}s` }}>
        {kind === "plates" ? <Plates /> : kind === "cubes" ? <Cubes /> : <Coins />}
      </div>
    </div>
  );
}

export default function HowItWorks() {
  const railRef = useRef<HTMLOListElement>(null);
  const lit = useInView(railRef, { once: true, amount: 0.6 });
  const reduce = !!useReducedMotion();
  const on = lit || reduce;

  return (
    <section aria-labelledby="how-title" className="w-full bg-[var(--surface-sunk)] py-24 text-text md:py-36">
      <div className="mx-auto max-w-[1180px] px-5 md:px-8">
        <div className="pcards-head" style={{ padding: 0, width: "auto" }}>
          <h2 id="how-title" className="pcards-h2">How it works</h2>
          <p className="pcards-lead">Pick a city. Earn twice.</p>
          <p className="pcards-sub">
            Go long any of 201 US housing markets from $1. Collect the city&apos;s rent through funding, and trade every monthly print on the side.
          </p>
        </div>

        <ol ref={railRef} aria-label="Steps" className="mx-auto mt-14 hidden max-w-[1180px] grid-cols-3 md:grid">
          {STEPS.map((st, i) => (
            <li key={st.tag} className="relative flex justify-center">
              {i > 0 && (
                <span aria-hidden className="absolute left-0 right-1/2 top-1/2 mr-8 h-px -translate-y-1/2 bg-[var(--line)]">
                  <motion.span
                    className="absolute inset-0 origin-left"
                    style={{ background: "linear-gradient(90deg,var(--line),var(--brass))" }}
                    initial={reduce ? false : { scaleX: 0 }}
                    animate={{ scaleX: on ? 1 : 0 }}
                    transition={{ duration: 0.5, ease: EASE, delay: i * 0.45 - 0.25 }}
                  />
                </span>
              )}
              {i < STEPS.length - 1 && (
                <span aria-hidden className="absolute left-1/2 right-0 top-1/2 ml-8 h-px -translate-y-1/2 bg-[var(--line)]">
                  <motion.span
                    className="absolute inset-0 origin-left"
                    style={{ background: "linear-gradient(90deg,var(--line),var(--brass))" }}
                    initial={reduce ? false : { scaleX: 0 }}
                    animate={{ scaleX: on ? 1 : 0 }}
                    transition={{ duration: 0.5, ease: EASE, delay: i * 0.45 + 0.1 }}
                  />
                </span>
              )}
              <motion.span
                className="num relative grid h-12 w-12 place-items-center rounded-[14px] bg-surface text-[17px] font-light"
                initial={reduce ? false : { boxShadow: "0 0 0 1px var(--line), 0 2px 6px #00000008", color: "var(--text-3)" }}
                animate={
                  on
                    ? { boxShadow: "0 0 0 1px var(--brass-on-dark), 0 8px 24px color-mix(in srgb, var(--brass) 22%, transparent)", color: "var(--brass-text)" }
                    : { boxShadow: "0 0 0 1px var(--line), 0 2px 6px #00000008", color: "var(--text-3)" }
                }
                transition={{ duration: 0.5, ease: EASE, delay: i * 0.45 }}
              >
                <span className="sr-only">Step </span>
                {i + 1}
              </motion.span>
            </li>
          ))}
        </ol>

        <div className="mt-8 grid gap-4 text-left md:mt-10 md:grid-cols-3">
          {STEPS.map((st, i) => (
            <motion.article
              key={st.tag}
              className="flex flex-col rounded-[22px] bg-surface p-5 md:p-6"
              style={{ boxShadow: "0 1px 0 #00000008, 0 10px 40px #0000000a" }}
              initial={reduce ? false : { opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.8, ease: EASE, delay: i * 0.12 }}
            >
              <div className="flex items-center gap-2">
                <span className="num grid h-6 w-6 place-items-center rounded-md bg-[var(--surface-sunk)] text-[11px] text-[var(--brass-text)] md:hidden" aria-hidden>
                  {i + 1}
                </span>
                <span className="w-fit rounded-full bg-[var(--surface-sunk)] px-3 py-1 text-[10px] font-semibold tracking-[1.2px] text-[var(--brass-text)]">
                  {st.tag}
                </span>
              </div>
              <h3 className="mt-4 text-[22px] font-normal tracking-[-0.02em]">
                {st.title}{" "}
                {st.info && <InfoDot label={`More about: ${st.title}`} align={i === STEPS.length - 1 ? "right" : "left"}>{st.info}</InfoDot>}
              </h3>
              <p className="mt-2 min-h-[3.2em] text-[14px] leading-relaxed text-muted">{st.body}</p>
              <div className="mt-6">
                <Art kind={st.art} delay={i * -2} />
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
