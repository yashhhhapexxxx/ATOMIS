"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { animate, AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { ArrowsOut, CaretDown, Minus, Plus } from "@phosphor-icons/react";
import s from "./engine/engine.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;
const GOLD = "var(--brass)";

function RentStrip() {
  return (
    <svg viewBox="0 0 240 64" aria-hidden="true">
      <rect x="20" y="20" width="62" height="24" rx="12" fill="rgba(255,255,255,.06)" stroke={GOLD} />
      <text x="51" y="36" textAnchor="middle" fontSize="10" fill="var(--brass-on-dark)" letterSpacing="1.4">SHORT</text>
      <rect x="158" y="20" width="62" height="24" rx="12" fill={GOLD} />
      <text x="189" y="36" textAnchor="middle" fontSize="10" fill="var(--dark)" letterSpacing="1.4" fontWeight="600">LONG</text>
      <line x1="88" y1="32" x2="150" y2="32" stroke="var(--brass-on-dark)" className={s.flow} />
      <path d="M146 28l6 4-6 4" fill="none" stroke="var(--brass-on-dark)" />
      <text x="119" y="24" textAnchor="middle" fontSize="9" fill="var(--brass-on-dark)">+ rent</text>
    </svg>
  );
}

function SkewStrip() {
  return (
    <svg viewBox="0 0 240 64" aria-hidden="true">
      <text x="24" y="22" fontSize="9" fill="var(--brass-on-dark)" letterSpacing="1.2">CROWDED 70% · PAYS</text>
      <text x="216" y="22" textAnchor="end" fontSize="9" fill="var(--text-2)" letterSpacing="1.2">FEE 0</text>
      <rect x="24" y="30" width="192" height="8" rx="4" fill="rgba(255,255,255,.1)" />
      <rect x="24" y="30" width="134" height="8" rx="4" fill={GOLD} />
      <line x1="158" y1="26" x2="158" y2="42" stroke="#fff" strokeOpacity=".7" />
    </svg>
  );
}

function HexStrip() {
  const hex = (cx: number, cy: number, r = 11) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
  const nodes: [number, number][] = [[90, 32], [110, 20], [130, 32], [110, 44], [150, 20], [150, 44]];
  return (
    <svg viewBox="0 0 240 64" aria-hidden="true">
      {nodes.map(([x, y], i) => (
        <polygon key={i} points={hex(x, y)} fill={i === 2 ? GOLD : "rgba(255,255,255,.05)"} stroke={GOLD} strokeOpacity={0.8} />
      ))}
      <text x="30" y="36" fontSize="9" fill="var(--brass-on-dark)" letterSpacing="1.2">YES</text>
      <text x="190" y="36" fontSize="9" fill="var(--text-2)" letterSpacing="1.2">NO</text>
    </svg>
  );
}

const ENGINES = [
  { n: "01", title: "Rent carry", Strip: RentStrip, cap: "Funding pays longs the city's rent yield minus the cash rate · Miami +2.85%/yr net" },
  { n: "02", title: "Contrarian premium", Strip: SkewStrip, cap: "Crowded side pays up to ~11%/yr · smaller side trades fee-free" },
  { n: "03", title: "Print markets (pm-AMM)", Strip: HexStrip, cap: "2 prediction markets per city on every data release · 416 per cycle" },
];

function Count({ run, reduce }: { run: boolean; reduce: boolean }) {
  const [v, setV] = useState(reduce ? 7.7 : 0);
  useEffect(() => {
    if (!run || reduce) return;
    const c = animate(0, 7.7, { duration: 1.6, delay: 0.9, ease: EASE, onUpdate: setV });
    return () => c.stop();
  }, [run, reduce]);
  return <span aria-hidden="true">+{(reduce ? 7.7 : v).toFixed(1)}%/yr</span>;
}

/* ---------- Playground ----------
   A node map you can explore: click an engine to open it and light its path into funding, drag any
   card to rearrange the map, drag the empty board to pan, and zoom with the controls. All copy is the
   section's existing text. Layout is in board units (W×H) and scaled to fit the container. */
const W = 1080, H = 560;
type Id = "e0" | "e1" | "e2" | "hub" | "res";
const START: Record<Id, { x: number; y: number }> = {
  e0: { x: 32, y: 40 }, e1: { x: 32, y: 210 }, e2: { x: 32, y: 380 }, hub: { x: 420, y: 170 }, res: { x: 786, y: 196 },
};
const NODE_W = { e: 268, hub: 272, res: 262 };
const RULES = [
  { text: "Funding settles every 8h", from: null },
  { text: "Longs earn rent yield − cash rate", from: 0 },
  { text: "Crowded side pays the premium", from: 1 },
] as const;
const HUB_HEAD = 74, ROW_H = 40;

function curve(x1: number, y1: number, x2: number, y2: number) {
  const dx = Math.max(40, (x2 - x1) / 2);
  return `M${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export default function EngineDiagram() {
  const ref = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-15% 0px" });
  const reduce = !!useReducedMotion();
  const on = inView || reduce;
  const t = (d = 0) => (reduce ? { duration: 0 } : { duration: 0.8, delay: d, ease: EASE });
  const [pos, setPos] = useState(START);
  const [moved, setMoved] = useState<Partial<Record<Id, true>>>({}); // cards the visitor has dragged keep their spot
  const [hts, setHts] = useState([62, 62, 62]);
  const nodeEls = useRef<(HTMLDivElement | null)[]>([]);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => setHts(nodeEls.current.map((el) => el?.offsetHeight ?? 62)));
    nodeEls.current.forEach((el) => el && ro.observe(el));
    return () => ro.disconnect();
  }, []);
  // undragged engines stack top to bottom with a fixed gap, so opening one pushes the next down
  const ePos = (i: number) => {
    const id = `e${i}` as Id;
    if (moved[id]) return pos[id];
    let y = 40;
    for (let k = 0; k < i; k++) if (!moved[`e${k}` as Id]) y += hts[k] + 18;
    return { x: START[id].x, y };
  };
  const [sel, setSel] = useState<number>(0);
  const [open, setOpen] = useState<number | null>(0);
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ id: Id | "board"; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const el = boxRef.current!;
    const ro = new ResizeObserver(() => setFit(Math.max(0.6, Math.min(1, el.clientWidth / W))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = fit * zoom;

  const down = (e: RPointerEvent) => {
    const id = (e.currentTarget as HTMLElement).dataset.node as Id | "board";
    if ((e.target as HTMLElement).closest("button,a") && id === "board") return;
    e.stopPropagation();
    const o = id === "board" ? pan : id.startsWith("e") ? ePos(+id[1]) : pos[id];
    drag.current = { id, sx: e.clientX, sy: e.clientY, ox: o.x, oy: o.y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.id === "board") setPan({ x: d.ox + dx, y: d.oy + dy });
    else { const id = d.id; if (!moved[id]) setMoved((m) => ({ ...m, [id]: true })); setPos((p) => ({ ...p, [id]: { x: Math.max(0, Math.min(W - 200, d.ox + dx / scale)), y: Math.max(0, Math.min(H - 60, d.oy + dy / scale)) } })); }
  };
  const up = () => { const d = drag.current; drag.current = null; return d?.moved; };

  const pick = (i: number) => { setSel(i); setOpen((o) => (o === i ? null : i)); };
  const reset = () => { setPos(START); setMoved({}); setZoom(1); setPan({ x: 0, y: 0 }); };

  // anchors
  const eOut = (i: number) => { const p = ePos(i); return [p.x + NODE_W.e, p.y + 30] as const; };
  const rowIn = (r: number) => [pos.hub.x, pos.hub.y + HUB_HEAD + r * ROW_H + ROW_H / 2] as const;
  const hubIn = [pos.hub.x, pos.hub.y + 34] as const;
  const hubOut = [pos.hub.x + NODE_W.hub, pos.hub.y + 34] as const;
  const resIn = [pos.res.x, pos.res.y + 34] as const;
  const links = [0, 1, 2].map((i) => {
    const r = RULES.findIndex((x) => x.from === i);
    const [x1, y1] = eOut(i), [x2, y2] = r >= 0 ? rowIn(r) : hubIn;
    return { i, d: curve(x1, y1, x2, y2) };
  });

  return (
    <section ref={ref} className={s.section} aria-labelledby="engine-h">
      <div className={s.inner}>
        <div className="pcards-head" style={{ padding: 0, width: "auto" }}>
          <h2 id="engine-h" className="pcards-h2">Inside the engine</h2>
          <p className="pcards-lead">Three engines, one rent-paying market</p>
          <p className="pcards-sub">Three on-chain mechanisms turn slow housing data into yield and liquidity</p>
        </div>

        <div ref={boxRef} className="eg-board" style={{ height: H * scale }} data-node="board" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className="eg-plane" style={{ width: W, height: H, transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}>
            <svg className="eg-links" width={W} height={H} aria-hidden="true">
              {links.map(({ i, d }) => (
                <path key={i} d={d} className={i === sel ? "eg-link is-on" : "eg-link"} />
              ))}
              <path d={curve(hubOut[0], hubOut[1], resIn[0], resIn[1])} className="eg-link is-on" />
            </svg>

            {[0, 1, 2].map((i) => {
              const id = `e${i}` as Id, { n, title, Strip, cap } = ENGINES[i], isOpen = open === i;
              return (
                <motion.div key={id} className={`eg-node ${sel === i ? "is-sel" : ""}`} ref={(el) => { nodeEls.current[i] = el; }} style={{ left: ePos(i).x, top: ePos(i).y, width: NODE_W.e }}
                  initial={reduce ? false : { opacity: 0, y: 16 }} animate={on ? { opacity: 1, y: 0 } : {}} transition={t(i * 0.1)}
                  data-node={id} data-moved={moved[id] ? "" : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={(e) => { e.stopPropagation(); if (!up()) pick(i); }}>
                  <button type="button" className="eg-node-head" aria-expanded={isOpen} onClick={(e) => e.preventDefault()}>
                    <span className={s.tag}>ENGINE {n}</span>
                    <span className="eg-node-title">{title}</span>
                    <CaretDown size={14} className="eg-caret" style={{ rotate: isOpen ? "180deg" : "0deg" }} />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div className="eg-node-body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.35, ease: [0.32, 0.72, 0, 1] }}>
                        <div className={s.strip}><Strip /></div>
                        <p className={s.cap}>{cap}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}

            <motion.div className="eg-node eg-hub" style={{ left: pos.hub.x, top: pos.hub.y, width: NODE_W.hub }}
              initial={reduce ? false : { opacity: 0, scale: 0.96 }} animate={on ? { opacity: 1, scale: 1 } : {}} transition={t(0.3)}
              data-node="hub" data-moved="" onPointerDown={down} onPointerMove={move} onPointerUp={(e) => { e.stopPropagation(); up(); }}>
              <div className="eg-hub-head">
                <svg width="28" height="28" viewBox="0 0 56 56" aria-hidden="true">
                  <path d="M8 28 L28 10 L48 28 V46 H8 Z" fill="none" stroke="var(--brass)" strokeWidth="4" strokeLinejoin="round" />
                  <path d="M20 36 h16 M28 28 v16" stroke="var(--brass)" strokeWidth="4" strokeLinecap="round" />
                </svg>
                <div><div className="eg-node-title">Shiller funding</div><div className="eg-sub">Rent → longs</div></div>
              </div>
              {RULES.map((r, k) => (
                <button key={r.text} type="button" className={`eg-rule ${r.from !== null && r.from === sel ? "is-on" : ""}`}
                  onPointerUp={(e) => { if (r.from !== null) { e.stopPropagation(); up(); setSel(r.from); setOpen(r.from); } }}
                  style={{ height: ROW_H }} data-k={k}>
                  {r.text}
                </button>
              ))}
            </motion.div>

            <motion.div className="eg-node eg-res" style={{ left: pos.res.x, top: pos.res.y, width: NODE_W.res }}
              initial={reduce ? false : { opacity: 0, x: 16 }} animate={on ? { opacity: 1, x: 0 } : {}} transition={t(0.5)}
              data-node="res" data-moved="" onPointerDown={down} onPointerMove={move} onPointerUp={(e) => { e.stopPropagation(); up(); }}>
              <span className="eg-sub">Backtest · 1× long</span>
              <p className="eg-res-line">Median return, 200 cities, 2015–26</p>
              <div className="eg-big"><span className="sr-only">+7.7% per year</span><Count run={on} reduce={reduce} /></div>
              <p className="eg-res-small">of which rent carry +45 pts · not guaranteed</p>
            </motion.div>
          </div>

          <div className="eg-zoom" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.1).toFixed(2)))}><Minus size={14} /></button>
            <span className="num">{Math.round(scale * 100)}%</span>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}><Plus size={14} /></button>
            <button type="button" aria-label="Reset view" onClick={reset}><ArrowsOut size={14} /></button>
          </div>
        </div>

        <p className={s.foot}>Funding settles every 8h · longs earn rent yield − cash rate · crowded side pays the premium</p>
      </div>
    </section>
  );
}
