"use client";
// H9 · Closing call to action. One clear ask in the middle, ASCII waves of brass at the sides.
import { ArrowRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import AsciiField from "./cta/AsciiField";

const EASE = [0.32, 0.72, 0, 1] as const;
const LINES = [["Start", "with", "one", "city."], ["Earn", "its", "rent", "while", "you", "hold."]];

export default function ClosingCta() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const reduce = !!useReducedMotion();
  const on = inView || reduce;
  let n = 0;
  return (
    <section aria-labelledby="closing-cta-title" className="cta-section">
      <div ref={ref} className="cta-panel">
        <AsciiField />
        <div className="cta-copy">
          <h2 id="closing-cta-title" className="cta-h2">
            {LINES.map((line, li) => (
              <span key={li} className="block">
                {line.map((w) => {
                  const d = n++ * 0.05;
                  return (
                    <motion.span key={w + li} className="inline-block" initial={reduce ? false : { opacity: 0, y: 22 }}
                      animate={on ? { opacity: 1, y: 0 } : undefined} transition={{ duration: 0.8, ease: EASE, delay: d }}>
                      {w}&nbsp;
                    </motion.span>
                  );
                })}
              </span>
            ))}
          </h2>
          <motion.p className="cta-sub" initial={reduce ? false : { opacity: 0, y: 14 }} animate={on ? { opacity: 1, y: 0 } : undefined} transition={{ duration: 0.8, ease: EASE, delay: 0.55 }}>
            201 housing markets · rent paid through funding · a prediction market on every print
          </motion.p>
          <motion.div className="cta-actions" initial={reduce ? false : { opacity: 0, y: 14 }} animate={on ? { opacity: 1, y: 0 } : undefined} transition={{ duration: 0.8, ease: EASE, delay: 0.7 }}>
            <Link href="/markets?m=MIAMI-HOME" className="cta-btn cta-btn-main">
              Trade Miami Home <ArrowRight size={16} weight="bold" aria-hidden />
            </Link>
            <a href="https://github.com/yashhhhapexxxx/ATOMIS" target="_blank" rel="noopener noreferrer" className="cta-btn cta-btn-ghost">Talk to the team<span className="sr-only"> (opens GitHub in a new tab)</span></a>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
