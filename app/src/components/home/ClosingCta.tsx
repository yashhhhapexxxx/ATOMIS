"use client";

import Link from "next/link";
import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import styles from "./cta/ClosingCta.module.css";

const LINES: { words: string[]; offset: number; accent?: boolean }[] = [
  { words: ["Pick", "a", "city."], offset: 0 },
  { words: ["We'll", "pay", "you", "its", "rent."], offset: 3, accent: true },
];

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white";

export default function ClosingCta() {
  const ref = useRef<HTMLHeadingElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  const reduce = useReducedMotion();

  return (
    <section aria-labelledby="closing-cta-title" className="px-4 py-16 sm:py-24">
      <div
        className={`${styles.panel} relative mx-auto flex min-h-[80vh] max-w-[1400px] items-center justify-center overflow-hidden rounded-3xl`}
      >
        {/* Skyline + water reflection (decorative) */}
        <div aria-hidden className={`${styles.zoom} pointer-events-none absolute inset-0`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hero/skyline-cutout.webp"
            alt=""
            loading="lazy"
            className="absolute inset-x-0 bottom-[18%] h-[82%] w-full object-cover object-bottom"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hero/skyline-cutout.webp"
            alt=""
            loading="lazy"
            className={`${styles.reflection} absolute inset-x-0 bottom-0 h-[18%] w-full object-cover object-bottom`}
          />
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(rgba(20,12,6,.55), rgba(20,12,6,.35) 50%, rgba(20,12,6,.7))",
          }}
        />

        <div className="relative z-10 flex max-w-5xl flex-col items-center px-6 py-20 text-center">
          <Link
            href="/council"
            className={`rounded text-sm font-medium text-white/85 underline-offset-4 hover:text-white hover:underline sm:text-base ${FOCUS}`}
          >
            Talk to the team →
          </Link>

          <h2
            id="closing-cta-title"
            ref={ref}
            className="mt-6 text-[clamp(2.5rem,7vw,6rem)] font-medium leading-[1.02] tracking-[-0.035em] text-white"
          >
            {LINES.map((line) => (
              <span key={line.offset} className="block">
                {line.words.map((w, wi) => (
                  <motion.span
                    key={wi}
                    className={`inline-block ${line.accent ? styles.accent : ""}`}
                    initial={reduce ? false : { opacity: 0.15, y: 24, filter: "brightness(0.6)" }}
                    animate={
                      reduce || inView ? { opacity: 1, y: 0, filter: "brightness(1)" } : undefined
                    }
                    transition={{
                      duration: 0.7,
                      delay: (line.offset + wi) * 0.06,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    {w}
                    {wi < line.words.length - 1 ? " " : ""}
                  </motion.span>
                ))}
              </span>
            ))}
          </h2>

          <p className="mt-6 max-w-2xl text-base text-white/70 sm:text-lg">
            201 housing markets · rent paid through funding · a prediction market on every print
          </p>

          <div className="mt-10 flex flex-col items-center gap-3 sm:flex-row">
            <Link
              href="/perps"
              className={`rounded-full bg-white px-7 py-3 text-sm font-medium text-[#1a0f0a] transition hover:bg-white/90 ${FOCUS}`}
            >
              Start trading
            </Link>
            <Link
              href="/shield"
              className={`rounded-full border border-white/25 bg-white/15 px-7 py-3 text-sm font-medium text-white backdrop-blur-md transition hover:bg-white/25 ${FOCUS}`}
            >
              Hedge my home
            </Link>
          </div>
          <p className="mt-5 text-xs uppercase tracking-[1.4px] text-white/60">
            Private by design · owners are verified by an attestor · only a value range goes on-chain, never the home&apos;s price
          </p>
        </div>
      </div>
    </section>
  );
}
