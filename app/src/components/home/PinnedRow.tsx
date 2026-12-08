"use client";
// A section whose row of cards slides sideways as you scroll down.
// Desktop: the section pins and vertical scroll moves the row, one card at a time.
// Phone and reduced motion: a plain swipeable row with snap points.
import { useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";

const EASE = [0.32, 0.72, 0, 1] as const;
// Cards slide in from the right as they enter view.
export const enter = (i: number, reduce: boolean) => ({
  initial: reduce ? false : { opacity: 0, x: 60 },
  whileInView: { opacity: 1, x: 0 },
  viewport: { once: true, amount: 0.15 },
  transition: { duration: 0.9, ease: EASE, delay: i * 0.08 },
} as const);

export default function PinnedRow({ id, titleId, head, children, className = "" }: { id?: string; titleId: string; head: React.ReactNode; children: React.ReactNode; className?: string }) {
  const reduce = !!useReducedMotion();
  const outer = useRef<HTMLElement>(null);
  const track = useRef<HTMLOListElement>(null);
  const [dist, setDist] = useState(0); // how far the row travels sideways; 0 = not pinned
  const { scrollYProgress } = useScroll({ target: outer, offset: ["start start", "end end"] });
  const x = useSpring(useTransform(scrollYProgress, [0.05, 0.95], [0, -dist]), { stiffness: 170, damping: 32, mass: 0.4 });

  useLayoutEffect(() => {
    const el = track.current!;
    const mq = matchMedia("(min-width: 900px)");
    const measure = () => setDist(mq.matches && !reduce ? Math.max(0, el.scrollWidth - el.clientWidth) : 0);
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    mq.addEventListener("change", measure);
    return () => { ro.disconnect(); mq.removeEventListener("change", measure); };
  }, [reduce]);

  const pinned = dist > 0;
  return (
    <section id={id} ref={outer} aria-labelledby={titleId} className={`pcards ${className}`} style={pinned ? { height: `calc(100vh + ${dist * 1.8}px)` } : undefined}>
      <div className={pinned ? "pcards-stage is-pinned" : "pcards-stage"}>
        <div className="pcards-head">{head}</div>
        <motion.ol ref={track} className={pinned ? "pcards-track" : "pcards-track is-swipe"} style={pinned ? { x } : undefined}>
          {children}
        </motion.ol>
      </div>
    </section>
  );
}
