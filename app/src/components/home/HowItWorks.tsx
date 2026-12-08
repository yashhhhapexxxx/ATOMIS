"use client";
// H7 · How it works, as a technical figure. An isometric map of the system (wallet, LP pool, attestor,
// oracle and its three sources, the housing markets) with packets running along the wires.
// Three steps (Deposit, Hold, Exit) light up their own wires; they auto-play while the section is in view,
// and clicking a step or a node jumps to it. On first view the blocks drop in one by one, like bricks.
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import InfoDot from "../InfoDot";

const EASE = [0.32, 0.72, 0, 1] as const;
const STEP_MS = 7000;

const STEPS = [
  { tag: "Deposit", title: "Open a position", body: "Deposit USDC and go long or short a city with up to 5× leverage, positions from $1.", info: "" },
  { tag: "Hold", title: "Hold & earn twice", body: "Funding pays longs the city’s rent yield every 8 hours.", info: "Median 5.87% gross. Each data release opens prediction markets on the next print." },
  { tag: "Exit", title: "Close anytime", body: "Trade 24/7 with no expiry. Homeowners can flip it: one click shorts their city to hedge their home.", info: "An attestor verifies ownership, and only a value range goes on-chain, never the price." },
] as const;

// ── isometric helpers (screen space, viewBox 720 × 660) ──
const C = 0.866;
type Pt = [number, number];
const add = (a: Pt, b: Pt, k = 1): Pt => [a[0] + b[0] * k, a[1] + b[1] * k];
const pts = (p: Pt[]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

function Plate({ c, n, u }: { c: Pt; n: number; u: number }) {
  const gx: Pt = [u * C, u / 2], gy: Pt = [-u * C, u / 2];
  const top: Pt = [c[0], c[1] - (n * u) / 2];
  const lines: string[] = [];
  for (let i = 1; i < n; i++) {
    const a = add(top, gy, i), b = add(a, gx, n), d = add(top, gx, i), e = add(d, gy, n);
    lines.push(`M${a[0]} ${a[1]}L${b[0]} ${b[1]}M${d[0]} ${d[1]}L${e[0]} ${e[1]}`);
  }
  const L = add(top, gy, n), B = add(top, add(gx, gy), n), R = add(top, gx, n);
  return (
    <g className="hw-plate">
      <polygon points={pts([L, add(L, [0, 5]), add(B, [0, 5]), add(R, [0, 5]), R, B])} className="hw-plate-side" />
      <polygon points={pts([top, R, B, L])} className="hw-plate-top" />
      <path d={lines.join("")} className="hw-plate-grid" />
    </g>
  );
}
const cellAt = (c: Pt, n: number, u: number, i: number, j: number): Pt =>
  [c[0] + (i - j) * u * C, c[1] - (n * u) / 2 + (i + j + 1) * u / 2];

function Cube({ p, s, h, tone }: { p: Pt; s: number; h: number; tone: string }) {
  const t: Pt = [p[0], p[1] - h];
  const L: Pt = [-s * C, 0], R: Pt = [s * C, 0], U: Pt = [0, -s / 2], D: Pt = [0, s / 2];
  return (
    <g className={`hw-cube hw-${tone}`}>
      <polygon className="hw-l" points={pts([add(t, L), add(t, D), add(p, D), add(p, L)])} />
      <polygon className="hw-r" points={pts([add(t, D), add(t, R), add(p, R), add(p, D)])} />
      <polygon className="hw-t" points={pts([add(t, U), add(t, R), add(t, D), add(t, L)])} />
    </g>
  );
}

// node positions
const WALLET: Pt = [360, 96], POOL: Pt = [150, 292], ATTEST: Pt = [360, 300], ORACLE: Pt = [585, 292], MARKETS: Pt = [360, 548];
const SOURCES: { name: string; p: Pt }[] = [{ name: "Zillow", p: [485, 96] }, { name: "Realtor.com", p: [585, 96] }, { name: "FHFA", p: [685, 96] }];
const MK = { n: 6, u: 28 };
const MIAMI = cellAt(MARKETS, MK.n, MK.u, 2, 2);
const CITIES: [number, number][] = [[0, 1], [1, 0], [3, 0], [4, 1], [0, 4], [1, 4], [4, 4], [5, 2], [2, 5], [5, 5], [0, 2], [3, 5]];
const PREDICT: [number, number][] = [[3, 2], [2, 3]];

const path = (p: Pt[]) => "M" + p.map(([x, y]) => `${x} ${y}`).join("L");
const WIRES = {
  dep: path([WALLET, [360, 196], [290, 196], [290, 530]]),
  pool: path([POOL, [150, 548], MARKETS]),
  att1: path([WALLET, ATTEST]),
  att2: path([ATTEST, [360, 500]]),
  src0: path([SOURCES[0].p, [485, 176], [585, 176], ORACLE]),
  src1: path([SOURCES[1].p, ORACLE]),
  src2: path([SOURCES[2].p, [685, 176], [585, 176], ORACLE]),
  orc: path([ORACLE, [585, 548], MARKETS]),
} as const;
type Wire = keyof typeof WIRES;
type Kind = "usdc" | "funding" | "data" | "long" | "short" | "check";
type Flow = { w: Wire; kind: Kind; back?: boolean; n?: number; dur?: number };

const FLOWS: Flow[][] = [
  [{ w: "dep", kind: "usdc" }, { w: "pool", kind: "long", n: 2, dur: 2.6 }, { w: "pool", kind: "short", back: true, n: 2, dur: 2.6 }],
  [{ w: "src0", kind: "data", n: 2 }, { w: "src1", kind: "data", n: 2 }, { w: "src2", kind: "data", n: 2 }, { w: "orc", kind: "data", dur: 3 }, { w: "dep", kind: "funding", back: true }],
  [{ w: "att1", kind: "check", n: 2, dur: 1.8 }, { w: "att2", kind: "short", n: 2, dur: 1.8 }, { w: "dep", kind: "usdc", back: true }],
];
const NODES_ON: string[][] = [["wallet", "pool", "markets"], ["wallet", "oracle", "sources", "markets"], ["wallet", "attestor", "markets"]];

function Packet({ f, i }: { f: Flow; i: number }) {
  const n = f.n ?? 3, dur = f.dur ?? 2.8;
  const move = <animateMotion dur={`${dur}s`} begin={`${(-i * dur) / n}s`} repeatCount="indefinite" path={WIRES[f.w]}
    {...(f.back ? { keyPoints: "1;0", keyTimes: "0;1", calcMode: "linear" } : {})} />;
  if (f.kind === "usdc") return <rect x={-4} y={-4} width={8} height={8} className="hw-pk-usdc">{move}</rect>;
  if (f.kind === "check") return <rect x={-1.5} y={-5} width={3} height={10} rx={1.5} className="hw-pk-check">{move}</rect>;
  return <circle r={4} className={`hw-pk-${f.kind}`}>{move}</circle>;
}

const LEGEND: { kind: Kind; label: string }[] = [
  { kind: "usdc", label: "USDC" }, { kind: "funding", label: "Funding" }, { kind: "data", label: "Data release" },
  { kind: "long", label: "Long / Short" }, { kind: "check", label: "Ownership check" },
];

export default function HowItWorks() {
  const reduce = !!useReducedMotion();
  const fig = useRef<HTMLDivElement>(null);
  const seen = useInView(fig, { once: true, amount: 0.3 });
  const inView = useInView(fig, { amount: 0.2 });
  const [step, setStep] = useState(0);
  const [hold, setHold] = useState(false); // pointer over the section pauses autoplay
  const [ready, setReady] = useState(false); // packets start after the blocks have landed
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    if (!seen) return;
    const id = setTimeout(() => setReady(true), reduce ? 0 : 1500);
    return () => clearTimeout(id);
  }, [seen, reduce]);
  const go = useCallback((i: number) => { setStep(i); setCycle((c) => c + 1); }, []);
  const playing = ready && inView && !hold && !reduce;
  const next = () => go((step + 1) % STEPS.length);

  const on = (id: string) => NODES_ON[step].includes(id);
  const nodeProps = (id: string, to: number, name: string, order: number) => ({
    className: `hw-node ${on(id) ? "is-on" : ""}`,
    role: "button" as const, tabIndex: 0, "aria-label": `${name}: show ${STEPS[to].tag}`,
    onClick: () => go(to),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(to); } },
    initial: reduce ? false : { opacity: 0, y: -28 },
    animate: seen || reduce ? { opacity: 1, y: 0 } : undefined,
    transition: { duration: 0.7, ease: EASE, delay: 0.12 * order },
  });
  const active = new Set(FLOWS[step].map((f) => f.w));
  const label = (p: Pt, text: string) => (
    <text className="hw-label" transform={`translate(${p[0]} ${p[1]}) rotate(-30)`}>{text}</text>
  );

  return (
    <section aria-labelledby="how-title" className="hw-section" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)}>
      <div className="hw-inner">
        <div className="pcards-head" style={{ padding: 0, width: "auto" }}>
          <h2 id="how-title" className="pcards-h2">How it works</h2>
          <p className="pcards-lead">Pick a city. Earn twice.</p>
          <p className="pcards-sub">Go long any of 201 US housing markets from $1. Collect the city&apos;s rent through funding, and trade every monthly print on the side.</p>
        </div>

        <div className="hw-grid">
          <ol className="hw-steps" aria-label="Steps">
            {STEPS.map((s, i) => {
              const cur = i === step;
              return (
                <li key={s.tag} className={`hw-step ${cur ? "is-on" : ""}`}>
                  <button type="button" className="hw-step-btn" aria-current={cur ? "step" : undefined} onClick={() => go(i)}>
                    <span className="hw-step-n num">{i + 1}</span>
                    <span className="hw-step-tag">{s.tag}</span>
                    <span className="hw-step-title">{s.title}</span>
                  </button>
                  <AnimatePresence initial={false}>
                    {cur && (
                      <motion.div className="hw-step-more" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.45, ease: EASE }}>
                        <p className="hw-step-body">
                          {s.body}{" "}
                          {s.info && <InfoDot label={`More about: ${s.title}`}>{s.info}</InfoDot>}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <span className="hw-bar" aria-hidden="true">
                    {cur && <span key={cycle} className="hw-bar-fill" style={{ animationDuration: `${STEP_MS}ms`, animationPlayState: playing ? "running" : "paused", opacity: reduce ? 0 : 1 }} onAnimationEnd={next} />}
                  </span>
                </li>
              );
            })}
          </ol>

          <div ref={fig} className="hw-fig">
            <svg viewBox="0 0 720 660" className="hw-svg" role="img" aria-label={`System map, step ${step + 1}: ${STEPS[step].title}. ${STEPS[step].body}`}>
              {/* wires sit under the nodes, so their ends tuck under each plate */}
              <g>
                {(Object.keys(WIRES) as Wire[]).map((w, k) => (
                  <motion.path key={w} d={WIRES[w]} className={`hw-wire ${active.has(w) ? "is-on" : ""} ${w === "att1" && step === 2 ? "is-check" : ""}`}
                    initial={reduce ? false : { pathLength: 0 }} animate={seen || reduce ? { pathLength: 1 } : undefined}
                    transition={{ duration: 0.9, ease: EASE, delay: 0.7 + k * 0.05 }} />
                ))}
              </g>
              {ready && !reduce && (
                <g key={`${step}-${cycle}`} className="hw-packets">
                  {FLOWS[step].flatMap((f, k) => Array.from({ length: f.n ?? 3 }, (_, i) => <Packet key={`${k}-${i}`} f={f} i={i} />))}
                </g>
              )}

              {/* top: wallet and the three sources */}
              <motion.g {...nodeProps("wallet", 0, "Wallet", 0)}>
                <Plate c={WALLET} n={2} u={28} />
                <g className="hw-lift"><Cube p={WALLET} s={20} h={22} tone="ink" /></g>
                {label([WALLET[0] - 56, WALLET[1] - 6], "Wallet")}
              </motion.g>
              {SOURCES.map((s, k) => (
                <motion.g key={s.name} {...nodeProps("sources", 1, s.name, 1 + k * 0.5)}>
                  <Plate c={s.p} n={1} u={30} />
                  <g className="hw-lift"><Cube p={s.p} s={12} h={10} tone="line" /></g>
                  <text className="hw-label hw-label-flat" x={s.p[0]} y={s.p[1] - 30} textAnchor="middle">{s.name}</text>
                </motion.g>
              ))}

              {/* middle: pool, attestor, oracle */}
              <motion.g {...nodeProps("pool", 0, "LP pool", 2)}>
                <Plate c={POOL} n={3} u={26} />
                <g className="hw-lift"><Cube p={POOL} s={22} h={24} tone="brass" /></g>
                {label([POOL[0] - 80, POOL[1] - 8], "LP pool")}
              </motion.g>
              <motion.g {...nodeProps("attestor", 2, "Attestor", 2.5)}>
                <Plate c={ATTEST} n={2} u={28} />
                <g className="hw-lift"><Cube p={ATTEST} s={18} h={20} tone="up" /></g>
                {label([ATTEST[0] - 62, ATTEST[1] - 6], "Attestor")}
              </motion.g>
              <motion.g {...nodeProps("oracle", 1, "Oracle", 3)}>
                <Plate c={ORACLE} n={3} u={26} />
                <g className="hw-lift"><Cube p={ORACLE} s={22} h={24} tone="predict" /></g>
                {label([ORACLE[0] - 80, ORACLE[1] - 8], "Oracle")}
              </motion.g>

              {/* bottom: the housing markets */}
              <motion.g className={`hw-node is-static ${on("markets") ? "is-on" : ""}`}
                initial={reduce ? false : { opacity: 0, y: -28 }} animate={seen || reduce ? { opacity: 1, y: 0 } : undefined} transition={{ duration: 0.7, ease: EASE, delay: 0.5 }}>
                <Plate c={MARKETS} n={MK.n} u={MK.u} />
                {label([MARKETS[0] - 172, MARKETS[1] - 10], "Housing markets")}
                {CITIES.filter(([i, j]) => i + j <= 4).map(([i, j]) => ({ i, j, p: cellAt(MARKETS, MK.n, MK.u, i, j) })).sort((a, b) => a.i + a.j - b.i - b.j).map(({ i, j, p }) => (
                  <motion.g key={`${i}-${j}`} initial={reduce ? false : { opacity: 0, y: -18 }} animate={seen || reduce ? { opacity: 1, y: 0 } : undefined}
                    transition={{ duration: 0.5, ease: EASE, delay: 0.7 + (i + j) * 0.05 }}>
                    <Cube p={p} s={13} h={10 + ((i * 7 + j * 3) % 4) * 4} tone="line" />
                  </motion.g>
                ))}
                {/* Miami lands again every time Deposit plays */}
                <motion.g key={step === 0 ? `m${cycle}` : "m"} initial={reduce || step !== 0 ? false : { y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 220, damping: 18, delay: ready ? 0.9 : 1.2 }}>
                  <Cube p={MIAMI} s={15} h={30} tone="brass" />
                  <text className="hw-label hw-label-flat hw-label-strong" x={MIAMI[0]} y={MIAMI[1] - 56} textAnchor="middle">Miami</text>
                </motion.g>
                {CITIES.filter(([i, j]) => i + j > 4).map(([i, j]) => ({ i, j, p: cellAt(MARKETS, MK.n, MK.u, i, j) })).sort((a, b) => a.i + a.j - b.i - b.j).map(({ i, j, p }) => (
                  <motion.g key={`${i}-${j}`} initial={reduce ? false : { opacity: 0, y: -18 }} animate={seen || reduce ? { opacity: 1, y: 0 } : undefined}
                    transition={{ duration: 0.5, ease: EASE, delay: 0.7 + (i + j) * 0.05 }}>
                    <Cube p={p} s={13} h={10 + ((i * 7 + j * 3) % 4) * 4} tone="line" />
                  </motion.g>
                ))}
                <AnimatePresence>
                  {step === 1 && ready && PREDICT.map(([i, j], k) => (
                    <motion.g key={`p${i}${j}`} initial={reduce ? false : { y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, y: -12 }}
                      transition={{ type: "spring", stiffness: 240, damping: 20, delay: 1.6 + k * 0.5 }}>
                      <Cube p={cellAt(MARKETS, MK.n, MK.u, i, j)} s={11} h={10} tone="predict" />
                    </motion.g>
                  ))}
                  {step === 2 && ready && (
                    <motion.g key="short" initial={reduce ? false : { y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, y: -12 }}
                      transition={{ type: "spring", stiffness: 240, damping: 18, delay: 1.2 }}>
                      <Cube p={cellAt(MARKETS, MK.n, MK.u, 3, 3)} s={13} h={16} tone="down" />
                    </motion.g>
                  )}
                </AnimatePresence>
              </motion.g>
            </svg>

            <ul className="hw-legend" aria-label="Legend">
              {LEGEND.map((l) => (
                <li key={l.kind}><span className={`hw-key hw-key-${l.kind}`} aria-hidden="true" />{l.label}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
