// Dot-matrix scenes for the problem cards. Each one is a pure draw(ctx, w, h, t, ptr) so the same
// loop runs all three. Everything is time-based (seconds), so a throttled tab never speeds up or jumps.
// The pointer acts like a lens: dots near it swell, which makes every card feel touchable.

export type Ptr = { x: number; y: number; on: number }; // on: 0..1, eased in/out by the loop
export type Scene = (c: CanvasRenderingContext2D, w: number, h: number, t: number, p: Ptr) => void;

export const lens = (x: number, y: number, p: Ptr, r = 70) => {
  if (!p.on) return 1;
  const d = Math.hypot(x - p.x, y - p.y);
  return d > r ? 1 : 1 + 0.9 * p.on * (1 - d / r) ** 2;
};
export const dot = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  if (r < 0.3) return;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
};
export const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

// 01. A house made of dots. A 3% slice gets selected and pulled out, then snaps back: you can't buy part of it.
export const house: Scene = (c, w, h, t, p) => {
  const cell = 9;
  const hw = Math.min(w * 0.7, h * 0.95), hx = (w - hw) / 2, top = h * 0.1, base = h * 0.92;
  const eave = top + (base - top) * 0.42, inset = hw * 0.1;
  const inHouse = (x: number, y: number) => {
    if (y > base || y < top) return false;
    if (y >= eave) return x > hx + inset && x < hx + hw - inset;
    const k = (y - top) / (eave - top); // roof triangle
    return Math.abs(x - (hx + hw / 2)) < (hw / 2) * k;
  };
  // the slice: a small block in the lower right, about 3% of the dots
  const sx0 = hx + hw - inset - cell * 4.5, sy0 = base - cell * 4.5;
  const cyc = (t % 3.6) / 3.6;
  const pull = cyc < 0.45 ? ease(cyc / 0.45) : cyc < 0.6 ? 1 : Math.max(0, 1 - (cyc - 0.6) / 0.16) * (1 + 0.12 * Math.sin((cyc - 0.6) * 60));
  const dx = pull * cell * 2.2, dy = -pull * cell * 1.4;
  for (let y = top; y <= base; y += cell) {
    for (let x = hx; x <= hx + hw; x += cell) {
      if (!inHouse(x, y)) continue;
      const inSlice = x >= sx0 && y >= sy0;
      const wave = 0.62 + 0.38 * Math.sin(t * 1.8 - (x + y) * 0.03);
      const px = inSlice ? x + dx : x, py = inSlice ? y + dy : y;
      c.fillStyle = inSlice ? "rgba(255,255,255,1)" : `rgba(255,255,255,${0.32 + 0.2 * wave})`;
      dot(c, px, py, cell * 0.3 * (inSlice ? 1.15 : wave) * lens(px, py, p));
    }
  }
  // selection frame around the slice
  c.strokeStyle = `rgba(255,255,255,${0.35 + 0.5 * pull})`;
  c.setLineDash([3, 3]); c.lineWidth = 1;
  c.strokeRect(sx0 - cell * 0.6 + dx, sy0 - cell * 0.6 + dy, cell * 4.7, cell * 4.7);
  c.setLineDash([]);
};

// 02. A price line made of dot columns. It stays flat for a "month", then jumps once when the index prints.
export const months: Scene = (c, w, h, t, p) => {
  const cell = 8, cols = Math.ceil(w / cell) + 1, period = 14; // columns per month
  const speed = 4.2; // columns per second
  const s = t * speed, off = (s % 1) * cell, first = Math.floor(s);
  const level = (m: number) => 0.55 + 0.2 * Math.sin(m * 1.7) + 0.12 * Math.sin(m * 0.6 + 1); // value for month m
  const floor = h * 0.94, span = h * 0.86;
  for (let i = 0; i < cols; i++) {
    const col = first + i, m = Math.floor(col / period), x = i * cell - off + cell / 2;
    const v = level(m), top = floor - span * v;
    const print = col % period === 0; // the one day a month the price moves
    const recent = 1 - Math.min(1, Math.abs(i - (cols - 3)) / 4); // the live edge glows
    for (let y = floor; y > floor - span - 1; y -= cell) {
      const filled = y >= top;
      if (filled) c.fillStyle = print ? "rgba(181,131,42,1)" : `rgba(20,27,38,${0.55 + 0.35 * recent})`;
      else c.fillStyle = "rgba(20,27,38,0.07)";
      dot(c, x, y, cell * (filled ? 0.32 : 0.18) * lens(x, y, p));
    }
  }
  // "next print" marker on the right
  const live = (cols - 3) * cell - off + cell / 2;
  const blink = 0.5 + 0.5 * Math.sin(t * 5);
  c.fillStyle = `rgba(181,131,42,${0.4 + 0.6 * blink})`;
  dot(c, live, floor - span * level(Math.floor((first + cols - 3) / period)) - cell, 3.5);
};

// 03. A sea of dots in perspective. Swells roll in and the surface keeps sinking: a crash nobody can hedge.
export const crash: Scene = (c, w, h, t, p) => {
  const rows = 22, horizon = h * 0.08;
  const sink = ((t % 9) / 9); // slow 9 s cycle
  const drop = ease(Math.min(1, sink / 0.75)) * (1 - Math.max(0, (sink - 0.9) / 0.1));
  for (let j = 0; j < rows; j++) {
    const z = j / (rows - 1); // 0 far, 1 near
    const y0 = horizon + (h * 0.86) * z ** 1.6;
    const gap = 6 + 12 * z, n = Math.ceil(w / gap) + 2;
    const amp = (4 + 22 * z) * (1 + drop * 0.6);
    for (let i = 0; i < n; i++) {
      const x = i * gap - ((t * 10 * (0.4 + z)) % gap);
      const wv = Math.sin(x * 0.012 + t * 1.2 + j * 0.45) + 0.5 * Math.sin(x * 0.031 - t * 0.8 + j * 0.2);
      const tilt = drop * (x / w) * 40 * z; // the right side falls further: price heading down
      const y = y0 + wv * amp * 0.5 + tilt;
      const crest = Math.max(0, -wv) * z;
      c.fillStyle = crest > 0.75 ? `rgba(240,123,95,${0.5 + 0.5 * z})` : `rgba(255,255,255,${0.15 + 0.7 * z})`;
      dot(c, x, y, (0.6 + 1.8 * z) * lens(x, y, p, 80));
    }
  }
};

// 04. The fix: a price that moves every moment and climbs, with rent dropping in as brass dots.
export const fixed: Scene = (c, w, h, t, p) => {
  const cell = 8, cols = Math.ceil(w / cell) + 1;
  const s = t * 3, off = (s % 1) * cell, first = Math.floor(s);
  const floor = h * 0.94, span = h * 0.8;
  const level = (k: number) => 0.42 + 0.004 * (k % 80) + 0.05 * Math.sin(k * 0.21) + 0.03 * Math.sin(k * 0.57); // always moving
  for (let i = 0; i < cols; i++) {
    const col = first + i, x = i * cell - off + cell / 2;
    const top = floor - span * Math.min(0.95, level(col) + (i / cols) * 0.3);
    for (let y = floor; y > floor - span - 1; y -= cell) {
      const filled = y >= top;
      c.fillStyle = filled ? `rgba(224,174,82,${0.45 + 0.5 * (i / cols)})` : "rgba(255,255,255,0.06)";
      dot(c, x, y, cell * (filled ? 0.32 : 0.18) * lens(x, y, p));
    }
  }
  // rent drops
  for (let k = 0; k < 6; k++) {
    const ph = ((t * 0.45 + k / 6) % 1), x = w * (0.15 + 0.7 * ((k * 0.618) % 1));
    const y = h * 0.04 + ph * h * 0.5;
    c.fillStyle = `rgba(255,224,160,${Math.sin(ph * Math.PI)})`;
    dot(c, x, y, 3 * lens(x, y, p));
  }
};
