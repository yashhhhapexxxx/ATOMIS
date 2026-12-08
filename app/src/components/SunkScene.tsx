"use client";
// 404 scene: the page "went underwater". A spring-mesh water surface with a few floating things:
// the 404 digits, two little iso buildings, a brick and two coins. Drag anything and toss it back in,
// move the mouse across the surface to ripple it, or shake the browser window to slosh the water.
// Plain canvas 2D, no libraries. Few bodies on purpose: calm, not crowded.
import Link from "next/link";
import { useEffect, useRef } from "react";

type Kind = "digit" | "tower" | "house" | "brick" | "usdc" | "sol";
type Body = { kind: Kind; label?: string; x: number; y: number; vx: number; vy: number; a: number; va: number; w: number; h: number; held?: boolean };

const COLS = 96;            // springs across the surface
const TENSION = 0.025, DAMP = 0.02, SPREAD = 0.22;

export default function SunkScene() {
  const cv = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = cv.current!, ctx = canvas.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, dpr = 1, raf = 0, level = 0, time = 0;
    const hgt = new Float32Array(COLS), vel = new Float32Array(COLS);
    let bodies: Body[] = [];
    let drag: { b: Body; dx: number; dy: number; px: number; py: number; t: number } | null = null;
    let wx = window.screenX, wy = window.screenY;
    const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

    function size() {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      level = H * 0.58;
    }
    let placedFor = 0;
    function setup() {
      size();
      if (Math.abs(W - placedFor) < 40 && bodies.length) return; // small resizes keep the scene as it is
      placedFor = W;
      const s = Math.min(1, W / 1100);
      const d = 150 * s;
      const mk = (kind: Kind, fx: number, fy: number, w: number, h: number, label?: string): Body =>
        ({ kind, label, x: W * fx, y: level - H * (0.32 + fy * 1.2), vx: 0, vy: 0, a: (Math.random() - .5) * .5, va: 0, w, h });
      bodies = [
        mk("digit", .36, -.02, d * .62, d, "4"), mk("digit", .5, .04, d * .62, d, "0"), mk("digit", .64, -.04, d * .62, d, "4"),
        mk("tower", .15, .12, 54 * s + 20, 92 * s + 30), mk("house", .84, .1, 70 * s + 20, 64 * s + 20),
        mk("brick", .26, .22, 58 * s + 16, 40 * s + 12), mk("usdc", .75, .26, 40 * s + 12, 40 * s + 12), mk("sol", .92, .3, 36 * s + 10, 36 * s + 10),
      ];
    }

    const colX = (i: number) => (i / (COLS - 1)) * W;
    function surfaceAt(x: number) {
      const f = Math.max(0, Math.min(COLS - 1.001, (x / W) * (COLS - 1))), i = Math.floor(f), t = f - i;
      return level + hgt[i] * (1 - t) + hgt[i + 1] * t + swell(x);
    }
    // slow ambient swell so the water is never dead still
    const swell = (x: number) => Math.sin(x * .007 + time * 1.1) * 5 + Math.sin(x * .016 - time * .7) * 2.5;
    function splash(x: number, force: number) {
      const i = Math.round((x / W) * (COLS - 1));
      for (let k = -2; k <= 2; k++) if (hgt[i + k] !== undefined) vel[i + k] += force * (1 - Math.abs(k) / 3);
    }

    function physics() {
      // window shake: moving the browser window sloshes everything
      const dx = window.screenX - wx, dy = window.screenY - wy; wx = window.screenX; wy = window.screenY;
      if (dx || dy) {
        for (let i = 0; i < COLS; i++) vel[i] += (dy * .6) + dx * .5 * (i / COLS - .5) * 2;
        for (const b of bodies) if (!b.held) { b.vx -= dx * .25; b.vy -= dy * .25; }
      }
      for (let i = 0; i < COLS; i++) { vel[i] += -TENSION * hgt[i] - DAMP * vel[i]; hgt[i] += vel[i]; }
      for (let pass = 0; pass < 4; pass++) for (let i = 0; i < COLS; i++) {
        if (i > 0) { const d = SPREAD * (hgt[i] - hgt[i - 1]); vel[i - 1] += d; }
        if (i < COLS - 1) { const d = SPREAD * (hgt[i] - hgt[i + 1]); vel[i + 1] += d; }
      }
      for (const b of bodies) {
        if (b.held) continue;
        const s = surfaceAt(b.x);
        const depth = Math.max(0, Math.min(1, (b.y + b.h * .3 - s) / b.h)); // 0 = above water, 1 = under
        const wasDry = (b.y + b.h * .3) < s + 2;
        b.vy += 0.35 - depth * 0.62;               // gravity vs buoyancy: floats ~1/3 submerged
        if (depth > 0) { b.vx *= .96; b.vy *= .92; b.va *= .94; b.va += (-b.a * .02) + (surfaceAt(b.x + 10) - surfaceAt(b.x - 10)) * .002; }
        else { b.vx *= .995; b.va *= .99; }
        b.x += b.vx; b.y += b.vy; b.a += b.va;
        if (wasDry && depth > 0 && b.vy > 3) splash(b.x, b.vy * 1.6);
        else if (depth > 0) splash(b.x, b.vy * .05); // bobbing pushes small ripples
        const m = b.w / 2;
        if (b.x < m) { b.x = m; b.vx = Math.abs(b.vx) * .5; }
        if (b.x > W - m) { b.x = W - m; b.vx = -Math.abs(b.vx) * .5; }
        if (b.y > H - b.h / 2) { b.y = H - b.h / 2; b.vy = -Math.abs(b.vy) * .3; }
        if (b.y < b.h / 2) { b.y = b.h / 2; b.vy = Math.abs(b.vy) * .3; }
      }
      // gentle separation so bodies don't stack on each other
      for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
        const A = bodies[i], B = bodies[j], dx2 = B.x - A.x, dy2 = B.y - A.y, d = Math.hypot(dx2, dy2) || 1, min = (A.w + B.w) * .45;
        if (d < min) { const p = (min - d) / d * .05; if (!A.held) { A.x -= dx2 * p; A.y -= dy2 * p; } if (!B.held) { B.x += dx2 * p; B.y += dy2 * p; } }
      }
    }

    // ---------- drawing ----------
    function iso(cx: number, cy: number, w: number, d: number, h: number, top: string, left: string, right: string, line: string) {
      // isometric box centred at (cx, cy) bottom-centre; w = width of each footprint side
      const hx = w * .5, hy = w * .29;
      const t = cy - h;
      ctx.lineWidth = 1.2; ctx.strokeStyle = line; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(cx - hx, cy - hy); ctx.lineTo(cx, cy); ctx.lineTo(cx, t); ctx.lineTo(cx - hx, t - hy); ctx.closePath(); ctx.fillStyle = left; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + hx, cy - hy); ctx.lineTo(cx, cy); ctx.lineTo(cx, t); ctx.lineTo(cx + hx, t - hy); ctx.closePath(); ctx.fillStyle = right; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, t); ctx.lineTo(cx - hx, t - hy); ctx.lineTo(cx, t - 2 * hy); ctx.lineTo(cx + hx, t - hy); ctx.closePath(); ctx.fillStyle = top; ctx.fill(); ctx.stroke();
      return { t, hx, hy };
    }
    function drawBody(b: Body, P: Record<string, string>) {
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
      const line = P.line;
      if (b.kind === "digit") {
        ctx.font = `600 ${b.h}px ${P.serif}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = P.text; ctx.fillText(b.label!, 0, b.h * .04);
      } else if (b.kind === "tower") {
        const { t, hx } = iso(0, b.h / 2, b.w * .9, 0, b.h * .72, P.surface, P.sunk, P.mid, line);
        ctx.fillStyle = P.brass; // windows
        for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) ctx.fillRect(-hx + 6 + c * (hx * .42), t + 10 + r * (b.h * .14) + c * 4, 4, 6);
      } else if (b.kind === "house") {
        const { t, hx, hy } = iso(0, b.h / 2, b.w * .8, 0, b.h * .42, P.surface, P.sunk, P.mid, line);
        ctx.beginPath(); ctx.moveTo(-hx, t - hy); ctx.lineTo(-hx * .2, t - hy - b.h * .38); ctx.lineTo(hx * .8, t - hy * 2 - b.h * .38 + hy); ctx.lineTo(hx, t - hy); ctx.lineTo(0, t); ctx.closePath();
        ctx.fillStyle = P.brass; ctx.fill(); ctx.strokeStyle = line; ctx.stroke();
        ctx.fillStyle = P.dark; ctx.fillRect(hx * .3, t + b.h * .12, 6, 10);
      } else if (b.kind === "brick") {
        const { t, hx, hy } = iso(0, b.h / 2, b.w * .9, 0, b.h * .4, P.surface, P.sunk, P.mid, line);
        for (const [sx, sy] of [[0, -hy * 1.5], [-hx * .5, -hy], [hx * .5, -hy], [0, -hy * .5]]) { // studs
          ctx.beginPath(); ctx.ellipse(sx, t + sy, hx * .2, hy * .2, 0, 0, Math.PI * 2); ctx.fillStyle = P.surface; ctx.fill(); ctx.strokeStyle = line; ctx.stroke();
        }
      } else {
        const r = b.w / 2, usdc = b.kind === "usdc";
        ctx.beginPath(); ctx.ellipse(0, 4, r, r * .92, 0, 0, Math.PI * 2); ctx.fillStyle = usdc ? "#1D5FA8" : "#111"; ctx.fill(); // edge
        ctx.beginPath(); ctx.ellipse(0, 0, r, r * .92, 0, 0, Math.PI * 2); ctx.fillStyle = usdc ? "#2775CA" : "#1B1B22"; ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(0, 0, r * .72, r * .66, 0, 0, Math.PI * 2); ctx.stroke();
        if (usdc) { ctx.fillStyle = "#fff"; ctx.font = `700 ${r}px ${P.sans}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("$", 0, 1); }
        else { const g = ctx.createLinearGradient(-r, 0, r, 0); g.addColorStop(0, "#9945FF"); g.addColorStop(1, "#14F195"); ctx.fillStyle = g;
          for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(-r * .38 + (k === 0 ? r * .1 : 0), k * r * .24 - r * .06); ctx.lineTo(r * .48, k * r * .24 - r * .06); ctx.lineTo(r * .38 - (k === 0 ? r * .1 : 0), k * r * .24 + r * .06); ctx.lineTo(-r * .48, k * r * .24 + r * .06); ctx.fill(); } }
      }
      ctx.restore();
    }

    function draw() {
      const P = { text: css("--text"), surface: css("--surface-raise"), sunk: css("--surface-sunk"), mid: css("--line"), line: css("--line-strong"),
        brass: css("--brass"), dark: css("--dark"), water: css("--predict"), serif: css("--font-serif4") || "Georgia, serif", sans: css("--font-geist") || "system-ui" };
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const under = bodies.filter((b) => b.y > surfaceAt(b.x) + b.h * .2);
      const over = bodies.filter((b) => !under.includes(b));
      // things that are mostly underwater are drawn first, then the water tints them
      under.forEach((b) => drawBody(b, P));
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let i = 0; i < COLS; i++) ctx.lineTo(colX(i), level + hgt[i] + swell(colX(i)));
      ctx.lineTo(W, H); ctx.closePath();
      ctx.save();
      ctx.fillStyle = P.water; ctx.globalAlpha = .5; ctx.fill();      // see-through water
      const g = ctx.createLinearGradient(0, level, 0, H);              // deeper = darker
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.35)");
      ctx.fillStyle = g; ctx.globalAlpha = 1; ctx.fill();
      ctx.restore();
      over.forEach((b) => drawBody(b, P));
      // light line on the surface, drawn last so it crosses floating things like a real waterline
      ctx.beginPath(); for (let i = 0; i < COLS; i++) ctx[i ? "lineTo" : "moveTo"](colX(i), level + hgt[i] + swell(colX(i)));
      ctx.strokeStyle = P.water; ctx.globalAlpha = .8; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
    }

    // fixed 60 Hz physics steps, so the water behaves the same on slow or throttled frames
    let prevT = 0, acc = 0;
    function loop(now: number) {
      acc += prevT ? Math.min(now - prevT, 140) : 16.7; prevT = now;
      while (acc >= 16.7) { time += 1 / 60; physics(); acc -= 16.7; }
      draw(); raf = requestAnimationFrame(loop);
    }

    // ---------- input ----------
    const pt = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    function onDown(e: PointerEvent) {
      const p = pt(e);
      const b = [...bodies].reverse().find((b) => Math.abs(p.x - b.x) < b.w * .6 && Math.abs(p.y - b.y) < b.h * .6);
      if (!b) return;
      b.held = true; drag = { b, dx: b.x - p.x, dy: b.y - p.y, px: p.x, py: p.y, t: performance.now() };
      canvas.setPointerCapture(e.pointerId); canvas.style.cursor = "grabbing";
    }
    let lastMove: { x: number; y: number } | null = null;
    function onMove(e: PointerEvent) {
      const p = pt(e);
      if (drag) {
        const now = performance.now(), dt = Math.max(8, now - drag.t);
        drag.b.vx = (p.x - drag.px) / dt * 16; drag.b.vy = (p.y - drag.py) / dt * 16;
        drag.b.x = p.x + drag.dx; drag.b.y = p.y + drag.dy; drag.b.va = drag.b.vx * .004;
        drag.px = p.x; drag.py = p.y; drag.t = now;
        return;
      }
      // skimming the surface ripples it
      if (lastMove && Math.abs(p.y - surfaceAt(p.x)) < 40) splash(p.x, (p.y - lastMove.y) * .3 + Math.abs(p.x - lastMove.x) * .08);
      lastMove = p;
      canvas.style.cursor = bodies.some((b) => Math.abs(p.x - b.x) < b.w * .6 && Math.abs(p.y - b.y) < b.h * .6) ? "grab" : "";
    }
    function onUp() { if (drag) { drag.b.held = false; drag = null; canvas.style.cursor = ""; } }

    setup();
    if (reduce) { draw(); } else { raf = requestAnimationFrame(loop); }
    const ro = new ResizeObserver(() => { setup(); if (reduce) draw(); }); ro.observe(canvas);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp);
    };
  }, []);

  return (
    <section className="sunk">
      <div className="sunk-head">
        <h1>This listing went underwater</h1>
        <p>Drag the 404 back in, or give the window a shake.</p>
        <div className="sunk-ctas">
          <Link href="/" className="btn hero-cta-primary">Back to home</Link>
          <Link href="/markets" className="btn hero-cta-secondary">Browse markets</Link>
        </div>
      </div>
      <canvas ref={cv} className="sunk-canvas" aria-hidden="true" />
    </section>
  );
}
