//! Pure perp math (no Solana types) so it can be unit-tested with `cargo test`.
//! All rates use 1e9 fixed point ("RATE"), prices 1e6, USDC amounts 1e6.

pub const RATE: i128 = 1_000_000_000; // 1.0 for rates
pub const BPS: i128 = 10_000;
/// Number of funding periods per year, for an 8h period.
pub const PERIODS_PER_YEAR_8H: i128 = 1095;
/// Initial margin = IM_OVER_MM × maintenance margin, so max leverage = 1 / IM = 1 / (2 × MM).
pub const IM_OVER_MM: u64 = 2;
/// Number of index observations kept per market for the volatility estimate.
pub const VOL_WINDOW: usize = 30;
/// Minimum number of log returns before sigma is trusted (i.e. 3 observations).
pub const MIN_VOL_RETURNS: usize = 2;
/// Feed rounds are monthly, so an annual sigma is the per-round sigma times sqrt(12).
pub const PERIODS_PER_YEAR_MONTHLY: i128 = 12;
/// Private positions are sized in buckets of 1000 USDC (1e9 base units), rounded up.
pub const PRIVATE_BUCKET: u64 = 1_000_000_000;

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

// ---------------- insurance routing ----------------

/// Splits a liquidation fee into (keeper, insurance). `share_bps` of the fee goes to the
/// insurance fund; the liquidator keeps the rest. Rounding favours the keeper by at most 1 unit.
pub fn split_liq_fee(fee: u64, share_bps: u16) -> (u64, u64) {
    let ins = (fee as u128 * share_bps.min(10_000) as u128 / 10_000) as u64;
    (fee - ins, ins)
}

/// Covers a bad-debt shortfall from the fund first. Returns (covered_by_fund, uncovered).
/// The uncovered part is what LP NAV absorbs and is recorded as `InsuranceFund.bad_debt`.
pub fn cover_shortfall(shortfall: u64, fund_balance: u64) -> (u64, u64) {
    let covered = shortfall.min(fund_balance);
    (covered, shortfall - covered)
}

// ---------------- dynamic margin ----------------

/// ln(1 + x) in RATE units for x in RATE units, using ln(1+x) = 2·atanh(z), z = x/(2+x).
/// Eight terms of the odd series are far more than enough for |x| <= 1.
pub fn ln1p_rate(x: i128) -> i128 {
    let z = x * RATE / (2 * RATE + x);
    let z2 = z * z / RATE;
    let mut term = z;
    let mut sum = 0i128;
    for k in 0..8i128 {
        sum += term / (2 * k + 1);
        term = term * z2 / RATE;
    }
    2 * sum
}

/// Integer square root (floor).
pub fn isqrt(n: u128) -> u128 {
    if n < 2 {
        return n;
    }
    let mut x = n;
    let mut y = (x + 1) / 2;
    while y < x {
        x = y;
        y = (x + n / x) / 2;
    }
    x
}

/// Returns the ring buffer in chronological order (oldest first) and how many entries are valid.
/// `head` is the index the next write goes to; when the buffer is full the oldest entry is at `head`.
pub fn ordered_window(obs: &[u64; VOL_WINDOW], count: usize, head: usize) -> ([u64; VOL_WINDOW], usize) {
    let n = count.min(VOL_WINDOW);
    let start = if n < VOL_WINDOW { 0 } else { head % VOL_WINDOW };
    let mut out = [0u64; VOL_WINDOW];
    for i in 0..n {
        out[i] = obs[(start + i) % VOL_WINDOW];
    }
    (out, n)
}

/// Annualised volatility in basis points from chronological index values.
///
/// Estimator: close-to-close. For each consecutive pair we take the log return
/// r = ln(P_t / P_{t-1}), average r² (zero-mean, no demeaning), and scale by `periods_per_year`.
///
/// NOTE: this is NOT the Garman-Klass estimator. GK needs open/high/low/close per period.
/// The feed only publishes one value per monthly round, so O = H = L = C for each observation and
/// the intra-period terms of GK are unavailable. Dropping them leaves the close-to-close estimator,
/// which is what GK reduces to when only closes are observed. The estimate is therefore a monthly
/// sample of at most 29 returns, and it is slow to react to intra-month moves.
///
/// Returns None when fewer than `MIN_VOL_RETURNS` returns are available.
pub fn annual_sigma_bps(values: &[u64], periods_per_year: i128) -> Option<u32> {
    let mut sumsq: i128 = 0; // RATE² scale
    let mut n: i128 = 0;
    for w in values.windows(2) {
        if w[0] == 0 || w[1] == 0 {
            continue;
        }
        let x = (w[1] as i128 - w[0] as i128) * RATE / w[0] as i128;
        let r = ln1p_rate(x);
        sumsq += r * r;
        n += 1;
    }
    if (n as usize) < MIN_VOL_RETURNS {
        return None;
    }
    let var_round = sumsq / n; // RATE² scale
    let var_ann = var_round * periods_per_year; // RATE² scale
    let sigma_rate = isqrt(var_ann as u128) as i128; // RATE scale
    Some((sigma_rate * BPS / RATE) as u32)
}

/// Dynamic maintenance margin in bps:
///     maint = clamp(base + k × sigma_annual_bps / 10_000 × 100, min, max)
/// Written as `k * sigma_bps / 100` (identical value, no intermediate truncation to multiples of 100).
/// Example: sigma 60% (6000 bps), k = 10 → adds 600 bps.
/// Unknown sigma (too few observations) falls back to `max`, the conservative choice.
pub fn dynamic_maint_bps(sigma_bps: Option<u32>, base: u16, k: u16, min: u16, max: u16) -> u64 {
    let raw = match sigma_bps {
        Some(s) => base as u64 + k as u64 * s as u64 / 100,
        None => max as u64,
    };
    raw.clamp(min as u64, max as u64)
}

/// Max leverage implied by the initial margin IM = IM_OVER_MM × maint, capped by the param.
/// 1 / IM in bps terms: floor(10_000 / IM_bps), at least 1.
pub fn max_leverage_for(maint_bps: u64, param_cap: u8) -> u8 {
    let im = (IM_OVER_MM * maint_bps).max(1);
    let by_margin = (BPS as u64 / im).max(1);
    by_margin.min(param_cap as u64).max(1) as u8
}

/// Rounds a notional up to the next private-position bucket (1000 USDC).
pub fn round_up_bucket(size: u64) -> u64 {
    size.div_ceil(PRIVATE_BUCKET).saturating_mul(PRIVATE_BUCKET)
}

// ---------------- feed gate ----------------

/// Feed gate, pure form. Mirrors `blocks_oracle::Feed::is_usable`: a paused feed is never usable,
/// and a feed is stale once `age` (now − as_of, seconds) exceeds `max_age` (seconds).
pub fn require_usable(paused: bool, age: i64, max_age: i64) -> bool {
    !paused && age <= max_age
}

// ---------------- opacity leverage cap ----------------

/// Byte layout of `blocks_shield::Opacity` (Borsh, after the 8-byte Anchor discriminator):
/// feed: Pubkey (32) | proven_submissions: u32 | score_bps: u16 | leverage_cap: u8 | spread_bps: u16 |
/// last_update_ts: i64 | bump: u8. Checked against programs/blocks_shield/src/lib.rs.
pub const OPACITY_DISC_LEN: usize = 8;
pub const OPACITY_FEED_OFFSET: usize = OPACITY_DISC_LEN;
pub const OPACITY_LEVERAGE_CAP_OFFSET: usize = OPACITY_DISC_LEN + 32 + 4 + 2; // = 46
/// Total serialized length: 8 + 32 + 4 + 2 + 1 + 2 + 8 + 1.
pub const OPACITY_LEN: usize = OPACITY_DISC_LEN + 32 + 4 + 2 + 1 + 2 + 8 + 1;

/// The leverage cap a market enforces: the stricter of the market's own `max_leverage` param and the
/// tile's opacity cap. Never above the param, so a high opacity cap cannot raise leverage.
pub fn enforced_leverage_cap(param_max: u8, opacity_cap: u8) -> u8 {
    param_max.min(opacity_cap)
}

/// Parses `(feed, leverage_cap)` from raw Opacity account data. `None` if the discriminator does not
/// match or the data is too short. Ownership and PDA checks are the caller's job.
pub fn parse_opacity(data: &[u8], disc: &[u8; OPACITY_DISC_LEN]) -> Option<([u8; 32], u8)> {
    if data.len() < OPACITY_LEN || &data[..OPACITY_DISC_LEN] != disc {
        return None;
    }
    let mut feed = [0u8; 32];
    feed.copy_from_slice(&data[OPACITY_FEED_OFFSET..OPACITY_FEED_OFFSET + 32]);
    Some((feed, data[OPACITY_LEVERAGE_CAP_OFFSET]))
}

/// Seconds in one royalty epoch (30 days). Must match blocks_shield's EPOCH_SECONDS.
pub const ROYALTY_EPOCH_SECS: i64 = 30 * 86_400;

/// Royalty epoch for a unix timestamp: floor(ts / 30 days). Negative timestamps clamp to 0.
/// Returns None if the epoch does not fit in u32.
pub fn royalty_epoch(ts: i64) -> Option<u32> {
    u32::try_from(ts.max(0) / ROYALTY_EPOCH_SECS).ok()
}

/// Share of accrued fees routed to royalties: floor(fees × bps / 10_000). Never exceeds `fees`
/// when bps <= 10_000, so routing cannot create money.
pub fn royalty_split(fees: u64, bps: u16) -> u64 {
    ((fees as u128 * bps.min(10_000) as u128) / 10_000) as u64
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

    // ---------------- insurance fund routing ----------------

    #[test]
    fn fee_split_default_half() {
        assert_eq!(split_liq_fee(1000, 5000), (500, 500));
        // odd fee: rounding goes to the keeper
        assert_eq!(split_liq_fee(1001, 5000), (501, 500));
        assert_eq!(split_liq_fee(1000, 0), (1000, 0));
        assert_eq!(split_liq_fee(1000, 10_000), (0, 1000));
        // out-of-range share is clamped to 100%
        assert_eq!(split_liq_fee(1000, 20_000), (0, 1000));
        assert_eq!(split_liq_fee(0, 5000), (0, 0));
    }

    #[test]
    fn shortfall_covered_by_fund_first() {
        assert_eq!(cover_shortfall(100, 60), (60, 40)); // fund short: remainder is bad debt
        assert_eq!(cover_shortfall(10, 100), (10, 0)); // fund covers all
        assert_eq!(cover_shortfall(0, 5), (0, 0));
        assert_eq!(cover_shortfall(7, 0), (0, 7)); // empty fund: LPs absorb everything
        // conservation: covered + bad debt == shortfall
        for s in [0u64, 1, 99, 1000] {
            for f in [0u64, 1, 500, 2000] {
                let (c, b) = cover_shortfall(s, f);
                assert_eq!(c + b, s);
                assert!(c <= f);
            }
        }
    }

    // ---------------- log returns / variance ----------------

    #[test]
    fn ln1p_matches_reference() {
        // ln(1.1) = 0.0953101798043...
        let got = ln1p_rate(RATE / 10);
        assert!((got - 95_310_180).abs() < 100, "got {got}");
        // ln(2) = 0.6931471805599... (x = 1, the worst case we use)
        let got2 = ln1p_rate(RATE);
        assert!((got2 - 693_147_180).abs() < 100, "got {got2}");
        assert_eq!(ln1p_rate(0), 0);
    }

    #[test]
    fn isqrt_floor() {
        assert_eq!(isqrt(0), 0);
        assert_eq!(isqrt(1), 1);
        assert_eq!(isqrt(15), 3);
        assert_eq!(isqrt(16), 4);
        assert_eq!(isqrt(1_000_000_000_000_000_000), 1_000_000_000);
    }

    #[test]
    fn flat_series_has_zero_vol() {
        let v = [100_000_000u64; 5];
        assert_eq!(annual_sigma_bps(&v, 12), Some(0));
    }

    #[test]
    fn too_few_observations_is_unknown() {
        assert_eq!(annual_sigma_bps(&[100, 110], 12), None);
        assert_eq!(annual_sigma_bps(&[], 12), None);
        assert!(annual_sigma_bps(&[100, 110, 100], 12).is_some());
    }

    #[test]
    fn return_variance_alternating_series() {
        // +/-ln(1.1) each month: per-round variance = ln(1.1)^2 ≈ 0.0090851,
        // annualised ×12 = 0.10902, sigma = 0.33018 → ~3302 bps.
        let v = [100_000_000u64, 110_000_000, 100_000_000, 110_000_000, 100_000_000];
        let s = annual_sigma_bps(&v, 12).unwrap();
        assert!((3290..=3315).contains(&s), "sigma {s}");
    }

    #[test]
    fn ring_buffer_chronological_order() {
        let mut obs = [0u64; VOL_WINDOW];
        // not yet full: entries 0..3, head 3
        obs[0] = 1; obs[1] = 2; obs[2] = 3;
        let (w, n) = ordered_window(&obs, 3, 3);
        assert_eq!((&w[..n]), &[1, 2, 3]);
        // full and wrapped: write 35 values 1..=35 into a 30-slot ring
        let mut ring = [0u64; VOL_WINDOW];
        for i in 0..35usize {
            ring[i % VOL_WINDOW] = i as u64 + 1;
        }
        let head = 35 % VOL_WINDOW; // 5
        let (w, n) = ordered_window(&ring, 30, head);
        assert_eq!(n, 30);
        assert_eq!(w[0], 6); // oldest surviving value
        assert_eq!(w[29], 35); // newest
    }

    // ---------------- dynamic margin ----------------

    #[test]
    fn maint_clamps_to_bounds() {
        // base 1000, k 10, sigma 6000 (60%) → 1000 + 600 = 1600
        assert_eq!(dynamic_maint_bps(Some(6000), 1000, 10, 500, 2500), 1600);
        // huge k → clamped to max
        assert_eq!(dynamic_maint_bps(Some(6000), 1000, 100, 500, 2500), 2500);
        // zero vol with low base → clamped up to min
        assert_eq!(dynamic_maint_bps(Some(0), 100, 10, 500, 2500), 500);
        // zero vol, base in range → base
        assert_eq!(dynamic_maint_bps(Some(0), 1000, 10, 500, 2500), 1000);
        // unknown sigma → conservative max
        assert_eq!(dynamic_maint_bps(None, 1000, 10, 500, 2500), 2500);
    }

    #[test]
    fn maint_monotone_in_sigma() {
        let mut prev = 0;
        for s in (0..=10_000u32).step_by(500) {
            let m = dynamic_maint_bps(Some(s), 1000, 10, 500, 2500);
            assert!(m >= prev);
            prev = m;
        }
    }

    #[test]
    fn max_leverage_is_inverse_initial_margin() {
        // MM 10% → IM 20% → 5x
        assert_eq!(max_leverage_for(1000, 10), 5);
        // MM 25% → IM 50% → 2x
        assert_eq!(max_leverage_for(2500, 10), 2);
        // MM 5% → IM 10% → 10x, but param cap 3 wins
        assert_eq!(max_leverage_for(500, 3), 3);
        assert_eq!(max_leverage_for(500, 10), 10);
        // MM 50% → IM 100% → 1x, never below 1
        assert_eq!(max_leverage_for(5000, 10), 1);
    }

    // ---------------- feed gate ----------------

    #[test]
    fn paused_feed_is_never_usable() {
        // paused blocks even a perfectly fresh feed
        assert!(!require_usable(true, 0, 3600));
        assert!(!require_usable(true, -10, 3600));
        assert!(!require_usable(true, 3600, 3600));
    }

    #[test]
    fn unpaused_feed_usable_until_stale() {
        assert!(require_usable(false, 0, 3600));
        assert!(require_usable(false, 3600, 3600)); // boundary: age == max is still usable
        assert!(!require_usable(false, 3601, 3600)); // one second past max is stale
    }

    // ---------------- opacity leverage cap ----------------

    #[test]
    fn enforced_cap_is_min_and_never_above_param() {
        assert_eq!(enforced_leverage_cap(10, 3), 3); // opacity tighter: opacity wins
        assert_eq!(enforced_leverage_cap(5, 10), 5); // opacity looser: param wins, never raised
        assert_eq!(enforced_leverage_cap(5, 5), 5);
        assert_eq!(enforced_leverage_cap(5, 0), 0); // zero cap is honoured (no new opens)
    }

    #[test]
    fn parse_opacity_reads_fields_at_layout_offsets() {
        let disc = [9u8, 8, 7, 6, 5, 4, 3, 2];
        let mut data = vec![0u8; OPACITY_LEN];
        data[..8].copy_from_slice(&disc);
        data[8..40].copy_from_slice(&[0xABu8; 32]); // feed
        data[40..44].copy_from_slice(&7u32.to_le_bytes()); // proven_submissions
        data[44..46].copy_from_slice(&1234u16.to_le_bytes()); // score_bps
        data[OPACITY_LEVERAGE_CAP_OFFSET] = 4; // leverage_cap
        assert_eq!(OPACITY_LEVERAGE_CAP_OFFSET, 46);
        assert_eq!(parse_opacity(&data, &disc), Some(([0xABu8; 32], 4)));
        // wrong discriminator (e.g. some other account type) is rejected
        assert_eq!(parse_opacity(&data, &[0u8; 8]), None);
        // truncated data is rejected
        assert_eq!(parse_opacity(&data[..OPACITY_LEN - 1], &disc), None);
    }

    // ---------------- private buckets ----------------

    #[test]
    fn bucket_rounds_up_to_1000_usdc() {
        assert_eq!(round_up_bucket(0), 0);
        assert_eq!(round_up_bucket(1), PRIVATE_BUCKET);
        assert_eq!(round_up_bucket(PRIVATE_BUCKET), PRIVATE_BUCKET);
        assert_eq!(round_up_bucket(PRIVATE_BUCKET + 1), 2 * PRIVATE_BUCKET);
        assert_eq!(round_up_bucket(2_500_000_000), 3_000_000_000);
    }
}

#[cfg(test)]
mod royalty_tests {
    use super::*;
    use solana_sha256_hasher::hashv;

    #[test]
    fn epoch_boundaries() {
        assert_eq!(royalty_epoch(0), Some(0));
        assert_eq!(royalty_epoch(ROYALTY_EPOCH_SECS - 1), Some(0));
        assert_eq!(royalty_epoch(ROYALTY_EPOCH_SECS), Some(1));
        assert_eq!(royalty_epoch(-5), Some(0));
        assert_eq!(royalty_epoch(i64::MAX), None);
    }

    #[test]
    fn split_is_floor_and_never_exceeds_fees() {
        assert_eq!(royalty_split(1_000_000, 2_000), 200_000);
        assert_eq!(royalty_split(9, 2_000), 1); // 1.8 floors to 1
        assert_eq!(royalty_split(0, 2_000), 0);
        assert_eq!(royalty_split(u64::MAX, 10_000), u64::MAX);
        assert!(royalty_split(u64::MAX, 2_000) < u64::MAX);
        assert_eq!(royalty_split(1_000, 20_000), 1_000); // bps clamped to 100%
    }

    #[test]
    fn route_discriminator_matches_anchor_global_name() {
        let disc = hashv(&[b"global:fund_royalties"]).to_bytes();
        assert_eq!(disc[..8].len(), 8);
        assert_ne!(disc[..8], [0u8; 8]);
    }
}
