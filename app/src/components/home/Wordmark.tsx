"use client";

import { motion, useInView, useReducedMotion } from "framer-motion";
import { useRef } from "react";

const WORD = "ATOMIS";
const FONT = "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif";
const GOLD = "linear-gradient(180deg, var(--brass-text) 0%, var(--brass) 45%, var(--brass-tint) 100%)";

export default function Wordmark() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const reduce = useReducedMotion();
  const animate = !reduce;

  return (
    <section
      ref={ref}
      aria-label="Atomis Markets"
      className="relative w-full overflow-hidden bg-[var(--surface-sunk)] select-none"
    >
      <div
        aria-hidden="true"
        className="relative flex justify-center whitespace-nowrap"
        style={{
          fontFamily: FONT,
          fontSize: "clamp(80px, 24vw, 420px)",
          lineHeight: 0.8,
          letterSpacing: "-0.02em",
          marginBottom: "-0.12em",
          paddingTop: "0.1em",
        }}
      >
        {WORD.split("").map((ch, i) => (
          <motion.span
            key={i}
            className="inline-block"
            style={{
              backgroundImage: GOLD,
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
              WebkitTextFillColor: "transparent",
            }}
            initial={animate ? { y: "40%", opacity: 0 } : false}
            animate={animate ? (inView ? { y: "0%", opacity: 1 } : { y: "40%", opacity: 0 }) : undefined}
            transition={{ duration: 0.8, delay: i * 0.07, ease: [0.22, 1, 0.36, 1] }}
          >
            {ch}
          </motion.span>
        ))}

        {animate && (
          <motion.span
            className="pointer-events-none absolute inset-0 flex justify-center"
            style={{
              backgroundImage:
                "linear-gradient(100deg, transparent 0%, transparent 40%, rgba(255,250,235,0.85) 50%, transparent 60%, transparent 100%)",
              backgroundSize: "250% 100%",
              backgroundRepeat: "no-repeat",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
              WebkitTextFillColor: "transparent",
              letterSpacing: "inherit",
              paddingTop: "0.1em",
            }}
            initial={{ backgroundPosition: "100% 0", opacity: 0 }}
            animate={
              inView
                ? { backgroundPosition: "0% 0", opacity: [0, 1, 1, 0] }
                : { backgroundPosition: "100% 0", opacity: 0 }
            }
            transition={{ duration: 1.6, delay: WORD.length * 0.07 + 0.4, ease: "easeInOut" }}
          >
            {WORD}
          </motion.span>
        )}
      </div>
    </section>
  );
}
