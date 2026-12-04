//! pm-AMM (Paradigm, "pm-AMM: A Uniform AMM for Prediction Markets", 2024), dynamic variant.
//!
//! State is the score d = y − x (NO reserve minus YES reserve). With effective liquidity
//! Leff = L·sqrt(T − t), the reserves implied by the invariant
//!     (y − x)·Φ((y − x)/Leff) + Leff·φ((y − x)/Leff) − y = 0
//! are  y(d) = d·Φ(d/Leff) + Leff·φ(d/Leff),  x(d) = y(d) − d.
//! Price of YES = Φ(d/Leff).  Liquidity shrinks toward expiry (prices settle as the print nears).
//!
//! Trades (c = USDC in, k = shares in), derived by minting/burning complete sets:
//!   buy YES : solve y(d') = y(d) + c,  YES out = d' − d
//!   buy NO  : solve x(d') = x(d) + c,  NO  out = d − d'
//!   sell YES k: d' = d − k, USDC out = y(d) − y(d')
//!   sell NO  k: d' = d + k, USDC out = x(d) − x(d')
//! Floats are used for clarity; BPF has software f64, ~bisection of 60 steps fits in CU limits.

pub fn phi(z: f64) -> f64 {
    0.398_942_280_401_432_7 * (-0.5 * z * z).exp()
}

/// Standard normal CDF via erf (Abramowitz–Stegun 7.1.26, |err| < 1.5e-7).
pub fn cdf(z: f64) -> f64 {
    let x = z / core::f64::consts::SQRT_2;
    let s = if x < 0.0 { -1.0 } else { 1.0 };
    let a = x.abs();
    let t = 1.0 / (1.0 + 0.327_591_1 * a);
    let y = 1.0
        - (((((1.061_405_429 * t - 1.453_152_027) * t) + 1.421_413_741) * t - 0.284_496_736) * t + 0.254_829_592)
            * t
            * (-a * a).exp();
    0.5 * (1.0 + s * y)
}

pub fn y_of(d: f64, leff: f64) -> f64 {
    let z = d / leff;
    d * cdf(z) + leff * phi(z)
}

pub fn x_of(d: f64, leff: f64) -> f64 {
    y_of(d, leff) - d
}

pub fn price_yes(d: f64, leff: f64) -> f64 {
    cdf(d / leff)
}

/// Effective liquidity: L · sqrt(days remaining), floored so it never hits 0.
pub fn leff(l: f64, secs_left: i64) -> f64 {
    let days = (secs_left.max(0) as f64) / 86_400.0;
    (l * days.sqrt()).max(l * 0.05)
}

/// Bisection for monotone increasing f on [lo, hi] solving f(d) = target.
fn solve_inc(f: impl Fn(f64) -> f64, target: f64, mut lo: f64, mut hi: f64) -> f64 {
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if f(mid) < target { lo = mid } else { hi = mid }
    }
    0.5 * (lo + hi)
}

/// Returns (new_d, shares_out).
pub fn buy_yes(d: f64, leff: f64, c: f64) -> (f64, f64) {
    let target = y_of(d, leff) + c;
    // y(d) is increasing in d; y(d') ≤ y(d) + (d'-d) bounds the search to [d, d + c/Φmin + big]
    let nd = solve_inc(|v| y_of(v, leff), target, d, d + c * 1e4 + leff * 10.0);
    (nd, nd - d)
}

pub fn buy_no(d: f64, leff: f64, c: f64) -> (f64, f64) {
    let target = x_of(d, leff) + c;
    // x(d) is decreasing in d → solve on g(v) = x(−v)
    let nv = solve_inc(|v| x_of(-v, leff), target, -d, -d + c * 1e4 + leff * 10.0);
    let nd = -nv;
    (nd, d - nd)
}

pub fn sell_yes(d: f64, leff: f64, k: f64) -> (f64, f64) {
    let nd = d - k;
    (nd, (y_of(d, leff) - y_of(nd, leff)).max(0.0))
}

pub fn sell_no(d: f64, leff: f64, k: f64) -> (f64, f64) {
    let nd = d + k;
    (nd, (x_of(d, leff) - x_of(nd, leff)).max(0.0))
}

/// USDC needed to seed a pool at YES-probability p: the pool holds y(d0) complete sets' NO side,
/// so collateral = max(x, y) at d0.
pub fn seed(p: f64, leff: f64) -> (f64, f64) {
    // invert price: find d with Φ(d/leff) = p
    let d0 = solve_inc(|v| cdf(v / leff), p, -leff * 8.0, leff * 8.0);
    (d0, y_of(d0, leff).max(x_of(d0, leff)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cdf_matches_known_values() {
        assert!((cdf(0.0) - 0.5).abs() < 1e-7);
        assert!((cdf(1.0) - 0.841_344_746).abs() < 1e-6);
        assert!((cdf(-1.96) - 0.024_997_895).abs() < 1e-6);
    }

    #[test]
    fn invariant_holds() {
        let l = 100.0;
        for d in [-150.0, -10.0, 0.0, 33.0, 400.0] {
            let y = y_of(d, l);
            let x = x_of(d, l);
            let inv = (y - x) * cdf((y - x) / l) + l * phi((y - x) / l) - y;
            assert!(inv.abs() < 1e-9, "d={d} inv={inv}");
            assert!(x >= -1e-9 && y >= -1e-9);
        }
    }

    #[test]
    fn buy_moves_price_and_round_trips() {
        let l = 100.0;
        let p0 = price_yes(0.0, l);
        let (d1, out) = buy_yes(0.0, l, 10.0);
        assert!(price_yes(d1, l) > p0);
        assert!(out > 10.0 && out < 20.0, "avg price must be between 0.5 and 1: out={out}");
        let (d2, back) = sell_yes(d1, l, out);
        assert!((d2).abs() < 1e-6);
        assert!((back - 10.0).abs() < 1e-6);
        let (d3, no_out) = buy_no(0.0, l, 10.0);
        assert!(price_yes(d3, l) < p0 && no_out > 10.0);
        let (_, back_no) = sell_no(d3, l, no_out);
        assert!((back_no - 10.0).abs() < 1e-6);
    }

    #[test]
    fn liquidity_shrinks_to_expiry() {
        assert!(leff(100.0, 30 * 86_400) > leff(100.0, 86_400));
        assert_eq!(leff(100.0, 0), 5.0);
    }
}
