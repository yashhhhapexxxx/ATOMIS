"use client";
// Runs one canvas scene: sizes for the screen, plays only while visible, eases the pointer in and out.
// Time is real seconds, so a throttled tab never jumps. Scenes read FONT.family to draw labels in the site font.
import { useEffect, useRef } from "react";
import type { Ptr, Scene } from "./problem/scenes";

export const FONT = { family: "sans-serif" };

export default function SceneCanvas({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, c = cv.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ptr: Ptr = { x: 0, y: 0, on: 0 };
    FONT.family = getComputedStyle(cv).fontFamily || FONT.family;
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

