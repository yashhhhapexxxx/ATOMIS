// Same formulas as blocks_perps/src/math.rs and blocks_predict/src/pmamm.rs, in floating point for display.

// ---------- perps ----------
/** mark = index × (1 + skew × skew_premium), skew = (L − S)/(L + S) */
export function markPrice(index: number, oiLong: number, oiShort: number, skewPremiumBps: number) {
  const tot = oiLong + oiShort;
  const skew = tot === 0 ? 0 : (oiLong - oiShort) / tot;
  return index * (1 + (skew * skewPremiumBps) / 10_000);
}

/**
 * Funding per period as a fraction of notional. Positive = longs pay shorts.
 *   f = clamped premium − (rent_yield − usdc_rate)/periods_per_year
 * So when the market is balanced, longs RECEIVE (rent yield − cash rate) per year.
 */
export function fundingRate(p: {
  index: number; mark: number; kappaBps: number; iotaBps: number; gammaBps: number;
  yieldBps: number; usdcRateBps: number; intervalSecs: number;
}) {
  const periods = (365 * 86_400) / Math.max(1, p.intervalSecs);
  const prem = ((p.mark - p.index) / Math.max(1, p.index)) * (p.kappaBps / 10_000);
  const iota = p.iotaBps / 10_000;
  const gamma = p.gammaBps / 10_000;
  const fPrem = prem + Math.min(gamma, Math.max(-gamma, iota - prem));
  const fCarry = (p.yieldBps - p.usdcRateBps) / 10_000 / periods;
  return { perPeriod: fPrem - fCarry, periods, annualLongReceives: -(fPrem - fCarry) * periods };
}

export function pnl(isLong: boolean, size: number, entry: number, mark: number) {
  const raw = (size * (mark - entry)) / Math.max(1e-9, entry);
  return isLong ? raw : -raw;
}

// ---------- pm-AMM (Paradigm, dynamic liquidity) ----------
const phi = (z: number) => 0.3989422804014327 * Math.exp(-0.5 * z * z);
export function cdf(z: number) {
  const x = z / Math.SQRT2;
  const s = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return 0.5 * (1 + s * y);
}
const yOf = (d: number, l: number) => d * cdf(d / l) + l * phi(d / l);
const xOf = (d: number, l: number) => yOf(d, l) - d;
export const leff = (l: number, secsLeft: number) => Math.max(l * Math.sqrt(Math.max(0, secsLeft) / 86_400), l * 0.05);
export const priceYes = (d: number, le: number) => cdf(d / le);

function solveInc(f: (v: number) => number, target: number, lo: number, hi: number) {
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) < target) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}
/** Shares received for `c` USDC (whole units), before the 0.2% fee. */
export function quoteBuy(yes: boolean, d: number, le: number, c: number) {
  if (yes) {
    const nd = solveInc((v) => yOf(v, le), yOf(d, le) + c, d, d + c * 1e4 + le * 10);
    return { shares: nd - d, newD: nd, newPrice: priceYes(nd, le) };
  }
  const nv = solveInc((v) => xOf(-v, le), xOf(d, le) + c, -d, -d + c * 1e4 + le * 10);
  return { shares: d + nv, newD: -nv, newPrice: priceYes(-nv, le) };
}
