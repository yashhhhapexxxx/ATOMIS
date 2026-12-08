// Canvas scenes for the Liquidity cards. Same contract as the problem cards: draw(ctx, w, h, t, ptr),
// time in seconds, pointer eased in and out. Each scene reacts to the pointer, so every card can be played with.
import { dot, ease, lens, type Scene } from "../problem/scenes";
import { FONT } from "../SceneCanvas";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const label = (c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, weight: number, fill: string, align: CanvasTextAlign = "left") => {
  c.font = `${weight} ${size}px ${FONT.family}`; c.textAlign = align; c.textBaseline = "alphabetic"; c.fillStyle = fill; c.fillText(s, x, y);
};
const bez = (a: number, b: number, cc: number, d: number, u: number) => {
  const v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * cc + u * u * u * d;
};

// 01. Traders on the left, orders flowing into one pool. The pool leans toward the pointer.
export const pool: Scene = (c, w, h, t, p) => {
  const cx0 = w * 0.7, cy0 = h * 0.46;
  const cx = cx0 + (p.x - cx0) * 0.1 * p.on, cy = cy0 + (p.y - cy0) * 0.1 * p.on;
  const R = Math.min(w, h) * 0.17 * (1 + 0.03 * Math.sin(t * 2));
  const n = 6, x0 = w * 0.1;
  for (let k = 0; k < n; k++) {
    const y = h * (0.1 + 0.72 * (k / (n - 1)));
    const col = k % 2 ? "194,65,45" : "18,128,92";
    const ax = x0 + 10, bx = w * 0.38, cxx = w * 0.42, dx = cx - R * 0.95;
    c.fillStyle = "rgba(20,27,38,0.13)";
    for (let u = 0.04; u < 1; u += 0.04) dot(c, bez(ax, bx, cxx, dx, u), bez(y, y, cy, cy, u), 1.2);
    for (let j = 0; j < 3; j++) {
      const u = (t * 0.3 + k * 0.17 + j / 3) % 1, px = bez(ax, bx, cxx, dx, u), py = bez(y, y, cy, cy, u);
      c.fillStyle = `rgba(${col},${Math.sin(u * Math.PI).toFixed(3)})`;
      dot(c, px, py, 3 * lens(px, py, p));
    }
    c.fillStyle = `rgb(${col})`;
    dot(c, x0, y, 6.5 * lens(x0, y, p));
  }
  // ripple and the pool itself, drawn as dots so it matches the rest of the page
  const f = (t * 0.7) % 1;
  c.strokeStyle = `rgba(181,131,42,${(0.45 * (1 - f)).toFixed(3)})`; c.lineWidth = 1.5;
  c.beginPath(); c.arc(cx, cy, R + 6 + f * R * 0.7, 0, Math.PI * 2); c.stroke();
  const cell = 7;
  c.fillStyle = "rgba(181,131,42,1)";
  for (let gy = -R; gy <= R; gy += cell) for (let gx = -R; gx <= R; gx += cell) {
    const d = Math.hypot(gx, gy); if (d > R) continue;
    const wv = 0.6 + 0.4 * Math.sin(t * 2.2 - d * 0.09);
    c.globalAlpha = 0.35 + 0.6 * wv;
    dot(c, cx + gx, cy + gy, cell * 0.34 * lens(cx + gx, cy + gy, p));
  }
  c.globalAlpha = 1;
  label(c, "Pool", cx, cy + R + 26, 13, 600, "rgba(20,27,38,0.75)", "center");
};

// 02. Long vs short, as two blocks of dots. Move the pointer to shift the split; the crowded side pays
// 5 bps into the pool below, the smaller side trades free.
export const skew: Scene = (c, w, h, t, p) => {
  const auto = 0.5 + 0.2 * Math.sin(t * 0.55);
  const s = auto + (clamp(p.x / w, 0.15, 0.85) - auto) * p.on; // long share
  const pad = 26, x0 = pad, x1 = w - pad, mid = x0 + (x1 - x0) * s;
  const top = h * 0.3, bot = h * 0.6, cell = 9, poolY = h * 0.86;
  const longCrowded = s >= 0.5;
  for (let y = top; y <= bot; y += cell) for (let x = x0; x <= x1; x += cell) {
    const crowded = x < mid === longCrowded;
    const wv = 0.6 + 0.4 * Math.sin(t * 1.8 - (x + y) * 0.03);
    c.fillStyle = crowded ? `rgba(255,255,255,${0.55 + 0.4 * wv})` : `rgba(150,236,196,${0.5 + 0.4 * wv})`;
    dot(c, x, y, cell * 0.32 * lens(x, y, p));
  }
  c.strokeStyle = "rgb(224,174,82)"; c.lineWidth = 2;
  c.beginPath(); c.moveTo(mid, top - 14); c.lineTo(mid, bot + 14); c.stroke();
  const L = Math.round(s * 100);
  const fee = "rgba(255,255,255,0.85)", free = "rgb(150,236,196)";
  label(c, `Long ${L}% · ${longCrowded ? "5 bps" : "free"}`, x0, top - 26, 13, 600, longCrowded ? fee : free);
  label(c, `Short ${100 - L}% · ${longCrowded ? "free" : "5 bps"}`, x1, top - 26, 13, 600, longCrowded ? free : fee, "right");
  // fees fall from the crowded side into the pool
  const xa = longCrowded ? x0 : mid, xb = longCrowded ? mid : x1;
  for (let k = 0; k < 12; k++) {
    const u = (t * 0.55 + k / 12) % 1, x = xa + (xb - xa) * ((k * 0.618 + 0.1) % 1), y = bot + 8 + (poolY - bot - 12) * ease(u);
    c.fillStyle = `rgba(224,174,82,${Math.sin(u * Math.PI).toFixed(3)})`;
    dot(c, x, y, 2.6);
  }
  c.fillStyle = "rgba(255,255,255,0.18)";
  c.beginPath(); c.roundRect(x0, poolY, x1 - x0, 6, 3); c.fill();
  label(c, "Pool", x0, poolY + 24, 12, 600, "rgba(255,255,255,0.7)");
};

// 03. pm-AMM liquidity: deepest at the first block, thinning as √(time left) toward the print.
// A playhead walks to the print; the pointer scrubs it.
export const amm: Scene = (c, w, h, t, p) => {
  const pad = 26, x0 = pad, x1 = w - pad, base = h * 0.8, top = h * 0.16, cell = 8;
  const Lq = (k: number) => Math.sqrt(Math.max(0, 1 - k));
  const auto = (t * 0.08) % 1;
  const now = auto + (clamp((p.x - x0) / (x1 - x0)) - auto) * p.on;
  const px = x0 + (x1 - x0) * now, py = base - (base - top) * Lq(now);
  const fade = clamp(Math.min(1 - auto, auto) * 12) + (1 - clamp(Math.min(1 - auto, auto) * 12)) * p.on;
  for (let x = x0; x <= x1; x += cell) {
    const k = (x - x0) / (x1 - x0), yTop = base - (base - top) * Lq(k);
    const near = Math.exp(-(((x - px) / 36) ** 2)) * fade;
    for (let y = base; y >= yTop; y -= cell) {
      c.fillStyle = `rgba(224,174,82,${(0.22 + 0.68 * near).toFixed(3)})`;
      dot(c, x, y, cell * 0.3 * lens(x, y, p));
    }
  }
  c.strokeStyle = "rgba(255,255,255,0.18)"; c.lineWidth = 1;
  c.beginPath(); c.moveTo(x0, base + 6); c.lineTo(x1, base + 6); c.stroke();
  c.strokeStyle = "rgb(224,174,82)"; c.lineWidth = 2.5; c.lineJoin = "round";
  c.beginPath();
  for (let i = 0; i <= 80; i++) { const k = i / 80, x = x0 + (x1 - x0) * k, y = base - (base - top) * Lq(k) - 6; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
  c.stroke();
  // playhead
  c.globalAlpha = fade;
  c.strokeStyle = "rgba(255,255,255,0.35)"; c.setLineDash([3, 4]); c.lineWidth = 1;
  c.beginPath(); c.moveTo(px, base + 6); c.lineTo(px, py - 6); c.stroke(); c.setLineDash([]);
  c.fillStyle = "rgba(224,174,82,0.25)"; dot(c, px, py - 6, 11 + 2 * Math.sin(t * 4));
  c.fillStyle = "#fff"; dot(c, px, py - 6, 4.5);
  c.globalAlpha = 1;
  label(c, "Liquidity", x0, top - 18, 12, 600, "rgba(255,255,255,0.6)");
  label(c, "Print", x1, base + 28, 12, 600, "rgba(255,255,255,0.6)", "right");
};

// 04. Open interest as dot bars that rise with demand but stop at the 2× pool line.
// Demand above the line is turned away (faint red). Hover pushes demand up where the pointer is.
export const cap: Scene = (c, w, h, t, p) => {
  const pad = 26, x0 = pad, x1 = w - pad, base = h * 0.92, capY = h * 0.26, cell = 8, gap = cell * 3;
  const nb = Math.floor((x1 - x0 - cell) / gap) + 1;
  const off = (x1 - x0 - cell - (nb - 1) * gap) / 2;
  for (let b = 0; b < nb; b++) {
    const bx = x0 + off + b * gap;
    const demand = 0.6 + 0.2 * Math.sin(t * 0.8 + b * 0.9) + 0.16 * Math.sin(t * 1.7 + b * 2.3) + p.on * 0.75 * Math.exp(-(((bx - p.x) / 46) ** 2));
    const want = base - (base - capY) * demand / 0.85, topY = Math.max(capY, want), hit = want < capY;
    for (let col = 0; col < 2; col++) {
      const x = bx + col * cell;
      for (let y = base; y >= topY - 0.5; y -= cell) {
        const atTop = hit && y - topY < cell * 1.5;
        c.fillStyle = atTop ? "rgb(240,123,95)" : `rgba(224,174,82,${(0.35 + 0.55 * (1 - (y - capY) / (base - capY))).toFixed(3)})`;
        dot(c, x, y, cell * 0.32 * lens(x, y, p));
      }
      if (hit) for (let y = capY - cell * 1.6, k = 0; y >= Math.max(want, capY - cell * 5); y -= cell, k++) {
        c.fillStyle = `rgba(240,123,95,${(0.3 - k * 0.06).toFixed(3)})`;
        dot(c, x, y, cell * 0.22);
      }
    }
  }
  const ly = capY - cell * 0.8;
  c.strokeStyle = "rgba(240,123,95,0.9)"; c.setLineDash([5, 4]); c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(x0, ly); c.lineTo(x1, ly); c.stroke(); c.setLineDash([]);
  c.font = `600 12px ${FONT.family}`;
  const tw = c.measureText("2× pool").width;
  c.fillStyle = "rgba(14,18,24,0.9)"; c.beginPath(); c.roundRect(x1 - tw - 12, ly - 22, tw + 12, 20, 6); c.fill();
  label(c, "2× pool", x1 - 6, ly - 7.5, 12, 600, "rgb(240,123,95)", "right");
};
