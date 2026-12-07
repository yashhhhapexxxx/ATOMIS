"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import {
  motion,
  useInView,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  type MotionValue,
} from "framer-motion";
import CoinFallback from "./problem/CoinFallback";
import { BAR_GRADIENT, EASE, HEADLINE, NUM_GRADIENT, STEPS, SUB } from "./problem/content";

const CoinRing = dynamic(() => import("./problem/CoinRing"), {
  ssr: false,
  loading: () => <CoinFallback />,
});

const MQ = "(min-width: 900px)";
function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(MQ);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(MQ).matches,
    () => true,
  );
}

function Ring(props: { progress?: MotionValue<number>; reduced: boolean; onFormed?: () => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <CoinFallback />;
  return <CoinRing {...props} onFail={() => setFailed(true)} />;
}

function Headline({ compact = false }: { compact?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduce = !!useReducedMotion();
  const words = HEADLINE.split(" ");
  return (
    <>
      <p className="text-[11.5px] font-semibold uppercase tracking-[1.4px] text-[#af8e5b]">The problem</p>
      <h2
        id="problem-title"
        ref={ref}
        aria-label={HEADLINE}
        className={
          compact
            ? "mt-4 max-w-[640px] text-[clamp(1.6rem,2.8vw,2.6rem)] font-medium leading-[1.06] tracking-[-0.035em] [@media(max-height:760px)]:text-[clamp(1.4rem,2.2vw,2rem)]"
            : "mt-5 max-w-[860px] text-[clamp(2rem,4.6vw,3.6rem)] font-medium leading-[1.06] tracking-[-0.035em]"
        }
      >
        {words.map((w, i) => (
          <motion.span
            key={i}
            aria-hidden
            className="inline-block whitespace-pre"
            initial={reduce ? false : { opacity: 0.08, y: "0.5em" }}
            animate={reduce || inView ? { opacity: 1, y: 0 } : { opacity: 0.08, y: "0.5em" }}
            transition={{ duration: 0.8, ease: EASE, delay: i * 0.06 }}
          >
            {w}
            {i < words.length - 1 ? " " : ""}
          </motion.span>
        ))}
      </h2>
      <p
        className={
          compact
            ? "mt-4 max-w-[520px] text-[15px] leading-relaxed text-muted [@media(max-height:760px)]:hidden"
            : "mt-6 max-w-[620px] text-base leading-relaxed text-muted md:text-lg"
        }
      >
        {SUB}
      </p>
    </>
  );
}

function StepBody({ s }: { s: (typeof STEPS)[number] }) {
  return (
    <>
      <span
        aria-hidden
        className="block text-[64px] font-light leading-none tracking-[-0.04em] [@media(max-height:760px)]:text-[48px]"
        style={{ background: NUM_GRADIENT, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}
      >
        {s.n}
      </span>
      <h3 className="mt-6 max-w-[440px] text-[clamp(1.6rem,2.6vw,2.4rem)] font-medium leading-[1.08] tracking-[-0.03em] text-text">
        {s.tagline}
      </h3>
      <p className="mt-4 max-w-[440px] text-[15.5px] leading-relaxed text-muted">{s.body}</p>
      <p className="mt-6 max-w-[440px] text-[11px] font-semibold uppercase leading-snug tracking-[1.3px] text-[#a07c45]">
        <span className="sr-only">Data: </span>
        {s.data}
      </p>
    </>
  );
}

function Closing({ show }: { show: boolean }) {
  return (
    <motion.p
      className="flex items-start gap-3 text-[15px] text-muted md:text-base"
      initial={false}
      animate={{ opacity: show ? 1 : 0, y: show ? 0 : 12 }}
      transition={{ duration: 0.7, ease: EASE }}
    >
      <span aria-hidden className="text-[#af8e5b]">→</span>
      <span>
        <span className="font-semibold text-text">Atomis fixes all three:</span> rent-paying housing perps, a market on
        every print, and a one-click hedge.
      </span>
    </motion.p>
  );
}

const BG = { background: "linear-gradient(180deg,#fbf8f1 0%,#f7f1e4 100%)" };

/* Desktop: 300vh section with a sticky 100vh stage; scroll progress drives the active step. */
function Pinned() {
  const outer = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: outer, offset: ["start start", "end end"] });
  const [step, setStep] = useState(0);
  const [end, setEnd] = useState(false);
  const [formed, setFormed] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const stageIn = useInView(stageRef, { once: true, amount: 0.3 });

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    setStep(p < 1 / 3 ? 0 : p < 2 / 3 ? 1 : 2);
    setEnd(p > 0.92);
  });

  // fallback: reveal steps a safety delay after the stage first enters view even if the intro hasn't reported
  useEffect(() => {
    if (!stageIn || formed) return;
    const t = setTimeout(() => setFormed(true), 2400);
    return () => clearTimeout(t);
  }, [stageIn, formed]);

  const active = formed ? step : -1;

  return (
    <section ref={outer} aria-labelledby="problem-title" className="relative w-full text-text" style={{ ...BG, height: "300vh" }}>
      <div ref={stageRef} className="sticky top-0 h-screen overflow-hidden">
        <div className="mx-auto grid h-full max-w-[1280px] grid-cols-2 gap-6 px-8">
          <div className="flex h-full flex-col py-[clamp(2.5rem,8vh,6rem)]">
            <Headline compact />
            <div className="relative mt-[clamp(1.5rem,5vh,3.5rem)] flex flex-1 gap-8">
              {/* progress bar */}
              <div aria-hidden className="relative w-[3px] shrink-0 overflow-hidden rounded-full bg-[#ece3d2]">
                <motion.div
                  className="absolute inset-x-0 top-0 h-full origin-top rounded-full"
                  style={{ background: BAR_GRADIENT }}
                  initial={false}
                  animate={{ scaleY: active < 0 ? 0 : (active + 1) / 3 }}
                  transition={{ duration: 0.8, ease: EASE }}
                />
              </div>
              <ol className="relative flex-1 list-none">
                {STEPS.map((s, i) => {
                  const on = i === active;
                  return (
                    <motion.li
                      key={s.n}
                      className="absolute inset-x-0 top-0"
                      style={{ pointerEvents: on ? "auto" : "none" }}
                      initial={false}
                      animate={{
                        opacity: on ? 1 : 0,
                        y: on ? 0 : i < active ? -28 : 28,
                        filter: on ? "blur(0px)" : "blur(6px)",
                      }}
                      transition={{ duration: 0.65, ease: EASE }}
                    >
                      <StepBody s={s} />
                    </motion.li>
                  );
                })}
              </ol>
            </div>
            <Closing show={end && formed} />
          </div>
          <div className="relative h-full">
            <Ring progress={scrollYProgress} reduced={false} onFormed={() => setTimeout(() => setFormed(true), 150)} />
          </div>
        </div>
      </div>
    </section>
  );
}

/* Mobile and reduced motion: no pin, stacked steps. */
function Stacked({ reduced, desktop }: { reduced: boolean; desktop: boolean }) {
  const listRef = useRef<HTMLOListElement>(null);
  const listIn = useInView(listRef, { once: true, amount: 0.15 });
  const endRef = useRef<HTMLDivElement>(null);
  const endIn = useInView(endRef, { once: true, amount: 0.6 });
  const ring = (
    <div className={desktop ? "relative h-[70vh] min-h-[420px]" : "relative h-[55vh] min-h-[320px]"}>
      <Ring reduced={reduced} />
    </div>
  );
  return (
    <section aria-labelledby="problem-title" className="w-full py-20 text-text md:py-32" style={BG}>
      <div className={`mx-auto max-w-[1180px] px-5 md:px-8 ${desktop ? "grid grid-cols-2 gap-10" : ""}`}>
        <div>
          {!desktop && ring}
          <div className={desktop ? "" : "mt-6"}>
            <Headline />
          </div>
          <ol ref={listRef} className="mt-12 grid list-none gap-4">
            {STEPS.map((s, i) => (
              <motion.li
                key={s.n}
                className="rounded-[10px] border border-[#e8dfcd] bg-white/80 p-7 shadow-[0_1px_0_#efe6d4]"
                initial={reduced ? false : { opacity: 0, y: 24, filter: "blur(8px)" }}
                animate={
                  reduced || listIn ? { opacity: 1, y: 0, filter: "blur(0px)" } : { opacity: 0, y: 24, filter: "blur(8px)" }
                }
                transition={{ duration: 0.9, ease: EASE, delay: 0.1 + i * 0.12 }}
              >
                <StepBody s={s} />
              </motion.li>
            ))}
          </ol>
          <div ref={endRef} className="mt-10">
            <Closing show={reduced || endIn} />
          </div>
        </div>
        {desktop && <div className="sticky top-[15vh] self-start">{ring}</div>}
      </div>
    </section>
  );
}

export default function ProblemCards() {
  const reduced = !!useReducedMotion();
  const desktop = useIsDesktop();
  if (desktop && !reduced) return <Pinned />;
  return <Stacked reduced={reduced} desktop={desktop} />;
}
