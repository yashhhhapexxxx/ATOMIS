// Success wave: a liquid halftone that floods a card, then drains to reveal the new state.
// Measured frame by frame from the "deploy -> live" reference (60 fps, card ~270 px wide):
//   0-200 ms    old content splits into red/cyan fringes            (GLITCH)
//   200-530 ms  a curved front floods up from the press point; its edge is
//               dithered and wobbles like liquid; colour bands ride the front
//               (yellow-green lead -> orange -> magenta -> violet -> blue)   (FLOOD)
//   530-600 ms  whole card is pixels                                  (HOLD)
//   600-1200 ms pixels drain from the card centre outward; the rim lingers
//               last in cyan-green, new content fringes then settles (DRAIN)
// Dots are squares on a ~6 px pitch; each cell has a fixed random threshold, so edges
// dissolve as a dither (no smooth alpha), which is what reads as "pixels", not a blur.

const SPECTRUM: [number, number, number][] = [
  [155, 225, 93], [245, 183, 0], [255, 107, 44], [224, 51, 138], [138, 63, 209], [63, 111, 224], [46, 196, 196],
];
function colour(t: number) {
  const x = Math.min(.999, Math.max(0, t)) * (SPECTRUM.length - 1), i = Math.floor(x), f = x - i;
  const a = SPECTRUM[i], b = SPECTRUM[i + 1];
  return `rgb(${a[0] + (b[0] - a[0]) * f | 0},${a[1] + (b[1] - a[1]) * f | 0},${a[2] + (b[2] - a[2]) * f | 0})`;
}
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export type HalftoneOpts = {
  x: number; y: number;              // origin in CSS px (usually the button that succeeded)
  cell?: number;                     // grid pitch in px
  duration?: number;                 // total ms
  glitch?: HTMLElement | null;       // element that gets the fringe class
  onCovered?: () => void;            // fires at full coverage: swap content here, hidden under the pixels
};

export function playHalftone(canvas: HTMLCanvasElement, { x: ox, y: oy, cell = 6, duration = 1200, glitch, onCovered }: HalftoneOpts) {
  return new Promise<void>((done) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { onCovered?.(); return done(); }
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const cols = Math.ceil(W / cell) + 1, rows = Math.ceil(H / cell) + 1;
    const gate = Float32Array.from({ length: cols * rows }, () => Math.random());
    const maxR = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy));
    const soft = Math.max(40, maxR * .35);                 // width of the dithered flood edge
    const half = Math.min(W, H) / 2;
    const t0 = performance.now();
    let covered = false;
    glitch?.classList.add("fx-glitch");

    function frame(now: number) {
      const ms = now - t0, t = Math.min(1, ms / duration);
      const k = ms / 1000;
      if (ms > 200) glitch?.classList.remove("fx-glitch");
      const flood = easeOut(clamp01((ms - 150) / (380 * duration / 1200)));
      const drain = easeInOut(clamp01((ms - 600 * duration / 1200) / (600 * duration / 1200)));
      if (!covered && flood >= .98) { covered = true; onCovered?.(); glitch?.classList.add("fx-glitch"); setTimeout(() => glitch?.classList.remove("fx-glitch"), 160); }
      const front = flood * (maxR + soft);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const x = i * cell + cell / 2, y = j * cell + cell / 2;
        // liquid wobble on the front: two slow travelling sine fields
        const wob = Math.sin(x * .045 + k * 7) * 9 + Math.sin(y * .06 - k * 5 + x * .02) * 7;
        const d = Math.hypot(x - ox, y - oy) + wob;
        const g = gate[j * cols + i];
        const inFlood = (front - d) / soft;                // >1 fully inside, 0..1 dithered edge
        if (inFlood <= g) continue;
        // drain from the centre outward; the rim (q -> 0) clears last
        const edge = Math.min(x, y, W - x, H - y);
        const q = clamp01(edge / half);
        if (drain > (1 - q) * .8 + g * .2) continue;
        // colour rides the front during the flood, then shifts cool as it drains
        const c = colour(clamp01((front - d) / (maxR * 1.1)) * .85 + drain * .35 * (1 - q) + (1 - q) * drain * .3);
        const pulse = .78 + .22 * Math.sin(x * .09 + y * .07 + k * 9);   // shimmer, like the reference
        const s = cell * .74 * pulse;
        ctx.fillStyle = c;
        ctx.globalAlpha = .92;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
      if (t < 1) requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, W, H); glitch?.classList.remove("fx-glitch"); if (!covered) onCovered?.(); done(); }
    }
    requestAnimationFrame(frame);
  });
}
