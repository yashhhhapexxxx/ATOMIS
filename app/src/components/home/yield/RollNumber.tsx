"use client";
// Odometer-style number: each digit is a vertical strip 0-9 that slides to its value, so changing the
// headline (on hover) reads as the number rolling, not swapping. Non-digits render as plain text.
import { motion, useReducedMotion } from "framer-motion";

const DIGITS = "0123456789";
export default function RollNumber({ value, className }: { value: string; className?: string }) {
  const reduce = !!useReducedMotion();
  return (
    <span className={`roll-num ${className ?? ""}`} aria-label={value}>
      {value.split("").map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={`${value.length}-${i}`} className="roll-num-cell" aria-hidden>
            <motion.span className="roll-num-strip" initial={false} animate={{ y: `${-Number(ch)}em` }}
              transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 210, damping: 26, mass: 0.6 }}>
              {DIGITS.split("").map((d) => <span key={d}>{d}</span>)}
            </motion.span>
          </span>
        ) : (
          <span key={`${value.length}-${i}`} aria-hidden>{ch}</span>
        ),
      )}
    </span>
  );
}
