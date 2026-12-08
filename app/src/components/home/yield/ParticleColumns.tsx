"use client";
// Histogram drawn as columns of sand-like particles. When the chart scrolls into view the grains pour
// in from above and settle; the pointer pushes them aside and they flow back. Hovering a column lifts
// it to the accent colour (the parent shows that column's value in the headline).
// Time-based, paused when off screen; reduced motion draws the settled state once.
import { useEffect, useRef } from "react";

type Col = { label: string; n: number };
export default function ParticleColumns({ data, accent, active, onActive }: { data: Col[]; accent: number; active: number | null; onActive: (i: number | null) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const act = useRef(active);
  useEffect(() => { act.current = active; }, [active]);

  useEffect(() => {
    const canvas = cv.current!, c = canvas.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const max = Math.max(...data.map((d) => d.n));
    let w = 0, h = 0, raf = 0, visible = false, started = -1, last = 0;
    let colors = { idle: "#8890A0", hot: "#B5832A", track: "rgba(0,0,0,.05)" };
    const readColors = () => {
      const cs = getComputedStyle(canvas);
      colors = { idle: cs.getPropertyValue("--text-3").trim() || colors.idle, hot: cs.getPropertyValue("--brass").trim() || colors.hot, track: cs.getPropertyValue("--surface-sunk").trim() || colors.track };
    };
    type P = { col: number; tx: number; ty: number; x: number; y: number; vy: number; ox: number; oy: number; delay: number };
    let ps: P[] = [];
    const ptr = { x: -999, y: -999 };
    const geom = () => {
      const gap = Math.max(8, w * 0.025), cw = (w - gap * (data.length - 1)) / data.length;
      return { gap, cw, base: h - 2, top: 8 };
    };
    const build = () => {
      const { gap, cw, base, top } = geom();
      const grain = Math.max(2.2, cw / 26), cols = Math.floor(cw / grain);
      ps = [];
      data.forEach((d, ci) => {
        const x0 = ci * (cw + gap), rows = Math.floor(((base - top) * (d.n / max)) / grain);
        for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
          if (Math.random() < 0.18) continue; // airy, like grains
          const tx = x0 + k * grain + grain / 2 + (Math.random() - 0.5) * grain * 0.6, ty = base - r * grain - grain / 2;
          ps.push({ col: ci, tx, ty, x: tx, y: reduce ? ty : -Math.random() * h * 0.6 - 10, vy: 0, ox: 0, oy: 0, delay: ci * 0.09 + r * 0.012 + Math.random() * 0.25 });
        }
      });
    };
    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      build(); readColors();
    };
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const el = started < 0 ? 0 : (now - started) / 1000;
      const { gap, cw, base, top } = geom();
      c.clearRect(0, 0, w, h);
      c.fillStyle = colors.track; // empty column tracks
      data.forEach((_, ci) => { c.beginPath(); c.roundRect(ci * (cw + gap), top, cw, base - top, 6); c.fill(); });
      let moving = false;
      const grain = Math.max(2.2, cw / 26);
      for (const p of ps) {
        if (!reduce && el > p.delay && p.y < p.ty) { p.vy += 2400 * dt; p.y = Math.min(p.ty, p.y + p.vy * dt); moving = true; }
        // pointer push, then ease back
        const dx = p.x + p.ox - ptr.x, dy = p.y + p.oy - ptr.y, d2 = dx * dx + dy * dy, R = 46;
        if (d2 < R * R && !reduce) { const d = Math.sqrt(d2) || 1, f = (1 - d / R) * 140 * dt; p.ox += (dx / d) * f * 6; p.oy += (dy / d) * f * 6; }
        p.ox *= 1 - Math.min(1, dt * 5); p.oy *= 1 - Math.min(1, dt * 5);
        if (Math.abs(p.ox) + Math.abs(p.oy) > 0.2) moving = true;
        const hot = act.current === null ? p.col === accent : p.col === act.current;
        c.globalAlpha = hot ? 1 : 0.55;
        c.fillStyle = hot ? colors.hot : colors.idle;
        c.fillRect(p.x + p.ox - grain * 0.32, p.y + p.oy - grain * 0.32, grain * 0.64, grain * 0.64);
      }
      c.globalAlpha = 1;
      return moving || el < 2.5;
    };
    const loop = (now: number) => { const go = draw(now); raf = visible && go ? requestAnimationFrame(loop) : 0; };
    const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { if (started < 0) started = performance.now(); kick(); } }, { threshold: 0.35 });
    const ro = new ResizeObserver(() => { size(); kick(); });
    const mo = new MutationObserver(() => { readColors(); kick(); });
    const colAt = (x: number) => { const { gap, cw } = geom(); const i = Math.floor(x / (cw + gap)); return i >= 0 && i < data.length && x - i * (cw + gap) <= cw ? i : null; };
    const move = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; onActive(colAt(ptr.x)); kick(); };
    const leave = () => { ptr.x = ptr.y = -999; onActive(null); kick(); };
    size(); io.observe(canvas); ro.observe(canvas);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerleave", leave);
    return () => { io.disconnect(); ro.disconnect(); mo.disconnect(); cancelAnimationFrame(raf); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerleave", leave); };
  }, [data, accent, onActive]);

  return <canvas ref={cv} aria-hidden="true" className="yc-particles" />;
}
