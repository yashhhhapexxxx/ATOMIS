// Copies the latest IDLs, indexer output and local deployment config into the app.
//   npm run sync     (run after `anchor build`, `python3 -m indexer.compute` or a new bootstrap)
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const app = path.resolve(import.meta.dirname, "..");
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

for (const f of fs.readdirSync(path.join(root, "blocks/target/idl"))) copy(path.join(root, "blocks/target/idl", f), path.join(app, "src/chain/idl", f));
for (const f of fs.readdirSync(path.join(root, "blocks/target/types"))) copy(path.join(root, "blocks/target/types", f), path.join(app, "src/chain/idl", f));

copy(path.join(root, "indexer/out/tiles.json"), path.join(app, "public/data/tiles.json"));
copy(path.join(root, "indexer/out/manifest.json"), path.join(app, "public/data/manifest.json"));
const hist = path.join(root, "indexer/out/history");
for (const f of fs.readdirSync(hist)) copy(path.join(hist, f), path.join(app, "public/data/history", f));

// demo USDC mint + bot wallets from the keepers' state (public keys only; no secrets)
const cluster = process.env.CLUSTER ?? "localnet";
const st = fs.existsSync(path.join(root, `keepers/.state.${cluster}.json`)) ? path.join(root, `keepers/.state.${cluster}.json`) : path.join(root, "keepers/.state.json");
const state = fs.existsSync(st) ? JSON.parse(fs.readFileSync(st, "utf8")) : {};
fs.writeFileSync(path.join(app, "public/data/config.json"),
  JSON.stringify({ usdcMint: state.usdcMint ?? null, bots: state.bots ?? [] }, null, 2));
console.log(`synced IDLs, ${fs.readdirSync(hist).length} histories, config usdcMint=${state.usdcMint ?? "none"}`);

// ---------- pitch statistics, computed from the real series (public/data/stats.json) ----------
{
  const tiles = JSON.parse(fs.readFileSync(path.join(root, "indexer/out/tiles.json"), "utf8")).tiles;
  const homes = tiles.filter((t) => t.kind === "home" && t.oracle);
  const USDC_RATE_BPS = 380; // same cash rate as the keepers (cashRateBps: 12-month avg 3-month T-bill)
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const name = (t) => t.name.replace(/ homes$/, "");

  // worst historic drawdown (peak → later trough) per metro, from the full monthly history
  const drawdowns = homes.map((t) => {
    const h = JSON.parse(fs.readFileSync(path.join(hist, `${t.id}.json`), "utf8"));
    let peak = h[0], worst = { dd: 0 };
    for (const p of h) {
      if (p.v > peak.v) peak = p;
      const dd = p.v / peak.v - 1;
      if (dd < worst.dd) worst = { dd, peak: peak.d, trough: p.d, peakV: peak.v, troughV: p.v };
    }
    return { id: t.id, name: name(t), dd_pct: +(100 * worst.dd).toFixed(1), peak: worst.peak, trough: worst.trough, peak_v: worst.peakV, trough_v: worst.troughV, months: h.length, first: h[0].d };
  }).sort((a, b) => a.dd_pct - b.dd_pct);

  // oracle agreement: each cross-check source vs Zillow, and how often the median overrode Zillow
  const dev = (t, i) => 100 * (t.oracle.values[i] / t.oracle.values[0] - 1);
  const oracle = {
    cities: homes.length,
    three_sources: homes.filter((t) => t.oracle.independent_sources === 3).length,
    median_not_zillow: homes.filter((t) => t.oracle.consensus !== t.oracle.values[0]).length,
    max_median_vs_zillow_pct: +Math.max(...homes.map((t) => Math.abs(100 * (t.oracle.consensus / t.oracle.values[0] - 1)))).toFixed(3),
    realtor_abs_dev_median_pct: +med(homes.map((t) => Math.abs(dev(t, 1)))).toFixed(3),
    fhfa_abs_dev_median_pct: +med(homes.map((t) => Math.abs(dev(t, 2)))).toFixed(3),
    realtor_yoy_median_pct: med(homes.map((t) => t.oracle.trends.realtor?.yoy_pct).filter((x) => x != null)),
    fhfa_yoy_median_pct: med(homes.map((t) => t.oracle.trends.fhfa?.yoy_pct).filter((x) => x != null)),
  };

  const yields = homes.map((t) => t.yield_bps);
  const buckets = [[0, 400], [400, 500], [500, 600], [600, 700], [700, 800], [800, 2000]].map(([lo, hi]) => ({
    label: hi === 2000 ? `${lo / 100}%+` : `${lo / 100}–${hi / 100}%`, n: yields.filter((y) => y >= lo && y < hi).length,
  }));

  // Austin replay window (real Zillow, the demo scenario)
  const aus = JSON.parse(fs.readFileSync(path.join(hist, "AUSTIN-HOME.json"), "utf8"));
  const at = (d) => aus.find((p) => p.d.startsWith(d));
  const a0 = at("2022-06"), a1 = at("2023-03");
  const austin = a0 && a1 ? {
    from: a0.d, to: a1.d, from_v: a0.v, to_v: a1.v, change_pct: +(100 * (a1.v / a0.v - 1)).toFixed(2),
    homeowner_loss_on_home: Math.round(a0.v - a1.v),
    long5x_return_pct: +(100 * 5 * (a1.v / a0.v - 1)).toFixed(1),
    short1x_hedge_gain_pct: +(100 * -(a1.v / a0.v - 1)).toFixed(2),
  } : null;

  const byYoy = [...homes].sort((a, b) => b.yoy_pct - a.yoy_pct);
  const byYield = [...homes].sort((a, b) => b.yield_bps - a.yield_bps);
  const pick = (t) => ({ id: t.id, name: name(t), yoy_pct: t.yoy_pct, yield_bps: t.yield_bps, level: t.level, carry_pct: +((t.yield_bps - USDC_RATE_BPS) / 100).toFixed(2) });
  const stats = {
    generated_at: Date.now(), as_of: homes[0]?.as_of,
    perps: homes.length + 1, metros: homes.length,
    rising: homes.filter((t) => t.yoy_pct > 0).length, falling: homes.filter((t) => t.yoy_pct < 0).length,
    median_yield_bps: med(yields), min_yield_bps: Math.min(...yields), max_yield_bps: Math.max(...yields),
    positive_carry: homes.filter((t) => t.yield_bps > USDC_RATE_BPS).length, usdc_rate_bps: USDC_RATE_BPS,
    yield_buckets: buckets,
    top_yield: byYield.slice(0, 10).map(pick), top_risers: byYoy.slice(0, 10).map(pick), top_fallers: byYoy.slice(-10).reverse().map(pick),
    drawdowns_worst: drawdowns.slice(0, 12), drawdown_median_pct: med(drawdowns.map((d) => d.dd_pct)),
    crashed_over_30pct: drawdowns.filter((d) => d.dd_pct <= -30).length,
    history_months_total: drawdowns.reduce((s, d) => s + d.months, 0),
    oracle, austin,
  };
  fs.writeFileSync(path.join(app, "public/data/stats.json"), JSON.stringify(stats, null, 2));
  console.log(`stats: ${stats.perps} perps, median yield ${stats.median_yield_bps}bps, ${stats.crashed_over_30pct} metros crashed >30% historically, median overrode Zillow in ${oracle.median_not_zillow}`);
}
