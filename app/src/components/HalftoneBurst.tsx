"use client";
// Card-sized success wave (see lib/halftone.ts). Put inside a `position: relative; overflow: hidden`
// card and bump `run` to fire it. Swap the card's content in `onCovered`: it happens while the card is
// fully covered by pixels, so the change is never seen directly. `origin` is a fraction of the card.
import { useEffect, useRef } from "react";
import { playHalftone } from "@/lib/halftone";

export default function HalftoneBurst({ run, origin = { x: 0.5, y: 1 }, onCovered }: { run: number; origin?: { x: number; y: number }; onCovered?: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const cb = useRef(onCovered);
  useEffect(() => { cb.current = onCovered; });
  useEffect(() => {
    if (!run) return;
    const c = cv.current!;
    playHalftone(c, { x: c.clientWidth * origin.x, y: c.clientHeight * origin.y, glitch: c.parentElement, onCovered: () => cb.current?.() });
  }, [run, origin.x, origin.y]);
  return <canvas ref={cv} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 5, borderRadius: "inherit" }} />;
}
