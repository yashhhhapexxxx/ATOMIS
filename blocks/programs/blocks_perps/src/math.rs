//! Pure perp math (no Solana types) so it can be unit-tested with `cargo test`.
//! All rates use 1e9 fixed point ("RATE"), prices 1e6, USDC amounts 1e6.

pub const RATE: i128 = 1_000_000_000; // 1.0 for rates
pub const BPS: i128 = 10_000;
/// Number of funding periods per year, for an 8h period.
pub const PERIODS_PER_YEAR_8H: i128 = 1095;

/// Skew in RATE units: (long − short) / (long + short), in [-1, 1].
pub fn skew(oi_long: u64, oi_short: u64) -> i128 {
    let tot = oi_long as i128 + oi_short as i128;
    if tot == 0 {
        return 0;
    }
    (oi_long as i128 - oi_short as i128) * RATE / tot
}

/// Mark = index × (1 + skew × skew_premium_bps/1e4).  vAMM-lite premium.
pub fn mark_price(index: u64, oi_long: u64, oi_short: u64, skew_premium_bps: u16) -> u64 {
    let s = skew(oi_long, oi_short);
    let adj = s * skew_premium_bps as i128 / BPS; // RATE units
    (index as i128 * (RATE + adj) / RATE) as u64
}

pub fn clamp(x: i128, lo: i128, hi: i128) -> i128 {
    x.max(lo).min(hi)
}

/// Funding rate for one period, RATE units. Positive = longs pay shorts.
///
/// premium part (Binance-style clamp, paper 03):
///     p      = (mark − index)/index × κ
///     f_prem = p + clamp(ι − p, −γ, +γ)
/// carry part (Shiller rent funding, paper 02):
///     f_carry = (rental_yield − usdc_rate) / periods_per_year
///     → longs RECEIVE the property's rental yield, net of the cash rate.
/// funding = f_prem − f_carry
pub fn funding_rate(
    index: u64,
    mark: u64,
    kappa_bps: u16,   // anchoring strength κ, e.g. 10000 = 1.0
    iota_bps: i32,    // ι per period, bps (Binance: 1 = 0.01%)
    gamma_bps: u16,   // clamp half-width per period, bps (Binance: 5 = 0.05%)
    yield_bps: u32,   // annual gross rental yield
    usdc_rate_bps: u32, // annual cash rate
    periods_per_year: i128,
) -> i128 {
    let idx = index.max(1) as i128;
    let p = (mark as i128 - idx) * RATE / idx * kappa_bps as i128 / BPS;
    let iota = iota_bps as i128 * RATE / BPS;
    let gamma = gamma_bps as i128 * RATE / BPS;
    let f_prem = p + clamp(iota - p, -gamma, gamma);
    let f_carry = (yield_bps as i128 - usdc_rate_bps as i128) * RATE / BPS / periods_per_year;
    f_prem - f_carry
}

/// Unrealised PnL in USDC (1e6) for a position of notional `size` opened at `entry`.
pub fn pnl(is_long: bool, size: u64, entry: u64, mark: u64) -> i128 {
    let d = mark as i128 - entry as i128;
    let raw = size as i128 * d / entry.max(1) as i128;
    if is_long { raw } else { -raw }
}

/// Funding owed by a position (positive = position pays), given cumulative index deltas.
/// cum_* are per-unit-notional RATE accumulators; longs pay +, shorts pay −.
pub fn funding_owed(is_long: bool, size: u64, cum_now: i128, cum_entry: i128) -> i128 {
    let d = (cum_now - cum_entry) * size as i128 / RATE;
    if is_long { d } else { -d }
}

/// Equity = collateral + pnl − funding owed.
pub fn equity(collateral: u64, pnl: i128, funding_owed: i128) -> i128 {
    collateral as i128 + pnl - funding_owed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mark_tracks_skew() {
        assert_eq!(mark_price(100_000_000, 0, 0, 50), 100_000_000);
        // all long → +0.5%
        assert_eq!(mark_price(100_000_000, 10, 0, 50), 100_500_000);
        assert_eq!(mark_price(100_000_000, 0, 10, 50), 99_500_000);
    }

    #[test]
    fn balanced_long_receives_rent() {
        // Miami: 6.65% yield, 4% cash rate, mark == index, Binance ι=1bp, γ=5bp
        let f = funding_rate(100_000_000, 100_000_000, 10_000, 1, 5, 665, 400, PERIODS_PER_YEAR_8H);
        // premium: p=0 → clamp(1bp,−5,5)=1bp ⇒ f_prem = 0.0001
        // carry  : 2.65%/1095 ≈ 0.0000242
        let expected = RATE / 10_000 - 265 * RATE / BPS / 1095;
        assert_eq!(f, expected);
        // With ι = 0 longs get paid (negative funding = longs receive)
        let f0 = funding_rate(100_000_000, 100_000_000, 10_000, 0, 5, 665, 400, PERIODS_PER_YEAR_8H);
        assert!(f0 < 0);
    }

    #[test]
    fn crowded_long_pays() {
        // all long → mark 0.5% above index → p = 50bp, outside clamp ⇒ f_prem = 50 − 5 = 45bp
        let mark = mark_price(100_000_000, 1, 0, 50);
        let f = funding_rate(100_000_000, mark, 10_000, 0, 5, 0, 0, PERIODS_PER_YEAR_8H);
        assert_eq!(f, 45 * RATE / BPS);
    }

    #[test]
    fn pnl_and_equity() {
        // $1000 long at 100, mark 105 → +$50
        assert_eq!(pnl(true, 1_000_000_000, 100_000_000, 105_000_000), 50_000_000);
        assert_eq!(pnl(false, 1_000_000_000, 100_000_000, 105_000_000), -50_000_000);
        let owed = funding_owed(true, 1_000_000_000, RATE / 1000, 0); // 0.1% of $1000 = $1
        assert_eq!(owed, 1_000_000);
        assert_eq!(funding_owed(false, 1_000_000_000, RATE / 1000, 0), -1_000_000);
        assert_eq!(equity(200_000_000, 50_000_000, 1_000_000), 249_000_000);
    }
}
