"use client";
// H2 · The problem, as a row of cards.
// Desktop: the section pins and vertical scroll slides the row sideways, one card at a time.
// Phone and reduced motion: a plain swipeable row with snap points.
// Each card carries a small live dot-matrix scene that acts out its problem (see problem/scenes.ts).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { HEADLINE, STEPS, SUB } from "./problem/content";
import { crash, fixed, house, months, type Ptr, type Scene } from "./problem/scenes";

const EASE = [0.32, 0.72, 0, 1] as const;
const CARDS: { scene: Scene; tone: "blue" | "light" | "dark" }[] = [
  { scene: house, tone: "blue" },
  { scene: months, tone: "light" },
  { scene: crash, tone: "dark" },
];

function SceneCanvas({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, c = cv.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ptr: Ptr = { x: 0, y: 0, on: 0 };
    let target = 0, raf = 0, visible = false, w = 0, h = 0, last = 0, t = 1.5;
    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const draw = () => { c.clearRect(0, 0, w, h); scene(c, w, h, t, ptr); };
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      t += dt;
      ptr.on += (target - ptr.on) * Math.min(1, dt * 10);
      draw();
      raf = visible ? requestAnimationFrame(loop) : 0;
    };
    const start = () => { if (!raf && !reduce) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); });
    const ro = new ResizeObserver(() => { size(); draw(); });
    const move = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; target = 1; if (reduce) { ptr.on = 1; draw(); } };
    const leave = () => { target = 0; if (reduce) { ptr.on = 0; draw(); } };
    size(); draw(); io.observe(cv); ro.observe(cv);
    cv.addEventListener("pointermove", move); cv.addEventListener("pointerleave", leave);
    return () => { io.disconnect(); ro.disconnect(); cancelAnimationFrame(raf); cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerleave", leave); };
  }, [scene]);
  return <canvas ref={ref} aria-hidden="true" className="pcard-scene" />;
}

const enter = (i: number, reduce: boolean) => ({
  initial: reduce ? false : { opacity: 0, x: 60 },
  whileInView: { opacity: 1, x: 0 },
  viewport: { once: true, amount: 0.15 },
  transition: { duration: 0.9, ease: EASE, delay: i * 0.08 },
} as const);

function Card({ i, reduce }: { i: number; reduce: boolean }) {
  const s = STEPS[i], { scene, tone } = CARDS[i];
  return (
    <motion.li className={`pcard pcard-${tone}`} {...enter(i, reduce)}>
      <div className="pcard-copy">
        <span className="pcard-n">{s.n}</span>
        <h3 className="pcard-title">{s.tagline}</h3>
        <p className="pcard-body">{s.body}</p>
      </div>
      <SceneCanvas scene={scene} />
      <p className="pcard-data"><span className="sr-only">Data: </span>{s.data}</p>
    </motion.li>
  );
}

function Answer({ reduce }: { reduce: boolean }) {
  return (
    <motion.li className="pcard pcard-answer" {...enter(3, reduce)}>
      <div className="pcard-copy">
        <h3 className="pcard-title">Atomis fixes all three</h3>
        <p className="pcard-body">Rent-paying housing perps, a market on every print, and a one-click hedge.</p>
      </div>
      <SceneCanvas scene={fixed} />
    </motion.li>
  );
}

export default function ProblemCards() {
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
    <section id="problem" ref={outer} aria-labelledby="problem-title" className="pcards" style={pinned ? { height: `calc(100vh + ${dist * 1.8}px)` } : undefined}>
      <div className={pinned ? "pcards-stage is-pinned" : "pcards-stage"}>
        <div className="pcards-head">
          <h2 id="problem-title" className="pcards-h2">The problem</h2>
          <p className="pcards-lead">{HEADLINE}</p>
          <p className="pcards-sub">{SUB}</p>
        </div>
        <motion.ol ref={track} className={pinned ? "pcards-track" : "pcards-track is-swipe"} style={pinned ? { x } : undefined}>
          {[0, 1, 2].map((i) => <Card key={i} i={i} reduce={reduce} />)}
          <Answer reduce={reduce} />
        </motion.ol>
      </div>
    </section>
  );
}
