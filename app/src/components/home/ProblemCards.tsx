"use client";
// H2 · The problem, as a row of cards.
// Desktop: the section pins and vertical scroll slides the row sideways, one card at a time.
// Phone and reduced motion: a plain swipeable row with snap points.
// Each card carries a small live dot-matrix scene that acts out its problem (see problem/scenes.ts).
import { motion, useReducedMotion } from "framer-motion";
import { HEADLINE, STEPS, SUB } from "./problem/content";
import { crash, fixed, house, months, type Scene } from "./problem/scenes";
import SceneCanvas from "./SceneCanvas";
import PinnedRow, { enter } from "./PinnedRow";

const CARDS: { scene: Scene; tone: "blue" | "light" | "dark" }[] = [
  { scene: house, tone: "blue" },
  { scene: months, tone: "light" },
  { scene: crash, tone: "dark" },
];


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
  return (
    <PinnedRow id="problem" titleId="problem-title"
      head={<>
        <h2 id="problem-title" className="pcards-h2">The problem</h2>
        <p className="pcards-lead">{HEADLINE}</p>
        <p className="pcards-sub">{SUB}</p>
      </>}>
      {[0, 1, 2].map((i) => <Card key={i} i={i} reduce={reduce} />)}
      <Answer reduce={reduce} />
    </PinnedRow>
  );
}
