"use client";
// ASCII waves behind the closing call to action. Each cell shows a character picked by brightness
// (" .:-=+*%#@"), so moving bands of light read as flowing text. Dense at the sides, empty in the middle
// so the words stay clear. The pointer brightens the field around it. Plays only while on screen.
import { useEffect, useRef } from "react";

const RAMP = " .:-=+*%#@";
const CW = 11, CH = 15; // cell size in px
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

export default function AsciiField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, c = cv.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const family = getComputedStyle(cv).fontFamily || "sans-serif";
    const ptr = { x: -999, y: -999, on: 0, target: 0 };
    let w = 0, h = 0, cols = 0, rows = 0, raf = 0, visible = false, last = 0, acc = 0, t = 3;
    const buckets: { ch: string; x: number; y: number }[][] = Array.from({ length: 7 }, () => []);
    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / CW); rows = Math.ceil(h / CH);
    };
    const draw = () => {
      c.clearRect(0, 0, w, h);
      for (const b of buckets) b.length = 0;
      const wide = w / h > 1.2;
      for (let r = 0; r < rows; r++) {
        const ny = (r / (rows - 1)) * 2 - 1;
        for (let k = 0; k < cols; k++) {
          const nx = (k / (cols - 1)) * 2 - 1;
          const d = wide ? Math.hypot(nx, ny * 0.38) : Math.hypot(nx * 0.55, ny);
          const mask = smooth(0.36, 0.88, d);
          if (mask < 0.02 && !ptr.on) continue;
          const v = 0.5 + 0.5 * Math.sin(k * 0.5 + 5 * Math.sin(r * 0.05 + t * 0.45 + k * 0.015));
          const band = 0.5 + 0.5 * Math.sin(r * 0.11 - t * 1.3 + k * 0.13);
          const x = k * CW + CW / 2, y = r * CH + CH / 2;
          const near = ptr.on * Math.exp(-((x - ptr.x) ** 2 + (y - ptr.y) ** 2) / 9000);
          const L = Math.min(1, Math.pow(mask * (0.3 + 0.7 * v * band), 0.75) + near * 0.8);
          const i = Math.floor(L * (RAMP.length - 1));
          if (i <= 0) continue;
          buckets[Math.min(6, Math.floor(L * 7))].push({ ch: RAMP[i], x, y });
        }
      }
      c.font = `500 12px ${family}`; c.textAlign = "center"; c.textBaseline = "middle";
      buckets.forEach((b, i) => {
        if (!b.length) return;
        c.fillStyle = i >= 6 ? "rgba(246,236,214,0.95)" : `rgba(224,174,82,${(0.28 + i * 0.12).toFixed(2)})`;
        for (const p of b) c.fillText(p.ch, p.x, p.y);
      });
    };
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      t += dt; acc += dt;
      ptr.on += (ptr.target - ptr.on) * Math.min(1, dt * 6);
      if (acc >= 1 / 30) { acc = 0; draw(); } // 30 fps is plenty for text and halves the work
      raf = visible ? requestAnimationFrame(loop) : 0;
    };
    const start = () => { if (!raf && !reduce) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); });
    const ro = new ResizeObserver(() => { size(); draw(); });
    const host = cv.parentElement!;
    const move = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; ptr.target = 1; };
    const leave = () => { ptr.target = 0; };
    size(); draw(); io.observe(cv); ro.observe(cv);
    host.addEventListener("pointermove", move); host.addEventListener("pointerleave", leave);
    return () => { io.disconnect(); ro.disconnect(); cancelAnimationFrame(raf); host.removeEventListener("pointermove", move); host.removeEventListener("pointerleave", leave); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="cta-ascii" />;
}
