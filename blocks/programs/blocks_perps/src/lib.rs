//! blocks_perps: one perpetual market per property index tile.
//! - LP vault is the counterparty (Jupiter-JLP style), so there is always a price.
//! - Funding = Binance-style clamped premium  −  (rental yield − cash rate): longs earn rent.
//! - Side OI caps + fee waiver for the less crowded side ("contrarian bonus").
//! - Partial liquidations (25% steps), permissionless keepers.
//! - Insurance fund (per market): receives `insurance_share_bps` of every liquidation fee and
//!   covers bad debt BEFORE LP NAV does. Uncovered remainder is counted in `InsuranceFund.bad_debt`.
//! - Volatility-based margin: maintenance = clamp(base + k·σ_pct, min, max), σ from a 30-observation
//!   ring buffer of feed values (close-to-close, see `math::annual_sigma_bps`). Initial margin is
//!   2 × maintenance, so max leverage = 1 / IM.
//! - Private positions (`open_position_private` family): size and entry are stored only as a
//!   commitment. See the doc comment on `open_position_private` for what is and is not hidden.
use anchor_lang::prelude::*;
use solana_sha256_hasher::hashv;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use blocks_oracle::Feed;

pub mod math;
use math::*;

declare_id!("CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA");

/// blocks_shield program id, hard-coded because blocks_shield depends on this crate (a Cargo
/// dependency would be a cycle). Must equal `declare_id!` in programs/blocks_shield/src/lib.rs.
pub const SHIELD_PROGRAM_ID: Pubkey = Pubkey::from_str_const("2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu");
/// Seed of blocks_shield's per-feed Opacity PDA: seeds ["opacity", feed] under SHIELD_PROGRAM_ID.
pub const OPACITY_SEED: &[u8] = b"opacity";
/// Anchor account discriminator of `blocks_shield::Opacity` = sha256("account:Opacity")[..8].
/// Hard-coded (sha256 is not const); `discriminator_constant_matches_hash` checks it against the hasher.
pub const OPACITY_DISC: [u8; 8] = [0xd3, 0xad, 0xc4, 0x58, 0x14, 0x47, 0x31, 0x70];

/// Feed gate used by every instruction that acts on a price. Delegates to the pure predicate.
fn feed_usable(feed: &Feed, now: i64) -> bool {
    require_usable(feed.paused, now - feed.as_of, feed.max_age_secs)
}

pub const MARKET_SEED: &[u8] = b"market";
pub const VAULT_SEED: &[u8] = b"vault";
/// Share of accrued taker fees routed to the shield's data-royalty pool, bps.
pub const ROYALTY_SHARE_BPS: u16 = 2_000;
/// PDA that signs the royalty CPI into blocks_shield (authority of `royalty_out`).
pub const ROYALTY_FUNDER_SEED: &[u8] = b"royalty_funder";
/// Perps-owned USDC account that holds royalty funds in transit to the shield pool.
pub const ROYALTY_OUT_SEED: &[u8] = b"royalty_out";
/// Lamports topped up into the funder PDA so it can pay rent for the shield's epoch account.
pub const FUNDER_RENT_TOPUP: u64 = 10_000_000;
pub const LP_SEED: &[u8] = b"lp";
pub const POS_SEED: &[u8] = b"pos";
/// Private positions use their own PDA namespace so an owner can hold one public and one private
/// position per side without a seed collision.
pub const PRIV_POS_SEED: &[u8] = b"ppos";
pub const INSURANCE_SEED: &[u8] = b"insurance";
pub const INS_VAULT_SEED: &[u8] = b"ins_vault";
pub const PRICE_SCALE: u128 = 1_000_000;
pub const TAKER_FEE_BPS: u64 = 5; // 0.05%
/// After keeper downtime, charge at most this many missed funding periods (at today's skew) instead of
/// all of them: a day of downtime must not wipe positions out. 21 × 8h = one week.
pub const MAX_CATCHUP_PERIODS: i64 = 21;
/// Default base maintenance margin (10%). Live maintenance is `vol_base_bps` plus a volatility term.
pub const MAINT_MARGIN_BPS: u64 = 1_000; // 10%
pub const LIQ_STEP_BPS: u64 = 2_500; // 25% per liquidation call
/// Total liquidation fee, as bps of the closed notional. Split between keeper and insurance fund.
pub const LIQ_FEE_BPS: u64 = 100; // 1% of the closed notional
pub const LP_RESERVE_BPS: u64 = 2_000;
/// Max one-side open interest as a multiple of LP NAV.
pub const LP_OI_MULT: i128 = 2;
/// Parcl lesson: ~$74M left right after its airdrop. LP money is locked 7 days after each deposit,
/// so traders always face stable capital.
pub const LP_COOLDOWN_SECS: i64 = 7 * 86_400; // LPs keep ≥ 20% of max side OI in the vault

/// Defaults for the new MarketParams fields (used by init_market when all vol fields are zero).
pub const DEFAULT_INSURANCE_SHARE_BPS: u16 = 5_000; // half of the liquidation fee
pub const DEFAULT_VOL_BASE_BPS: u16 = MAINT_MARGIN_BPS as u16; // 10%
pub const DEFAULT_VOL_K: u16 = 10; // +10 bps maintenance per vol point (6000 bps σ → +600 bps)
pub const DEFAULT_VOL_MIN_BPS: u16 = 500; // 5%
pub const DEFAULT_VOL_MAX_BPS: u16 = 2_500; // 25%

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct MarketParams {
    pub kappa_bps: u16,
    pub iota_bps: i32,
    pub gamma_bps: u16,
    pub usdc_rate_bps: u32,
    pub skew_premium_bps: u16,
    pub max_leverage: u8,
    pub oi_cap_side: u64,
    pub funding_interval_secs: i64,
    // ---- added in v2 (appended so older layouts keep their field order) ----
    /// Share of every liquidation fee routed into the insurance fund, bps. Rest goes to the keeper.
    pub insurance_share_bps: u16,
    /// Maintenance margin at σ = 0, bps.
    pub vol_base_bps: u16,
    /// Maintenance bps added per whole vol point (σ_annual_bps / 100).
    pub vol_k: u16,
    /// Floor for dynamic maintenance margin, bps.
    pub vol_min_bps: u16,
    /// Ceiling for dynamic maintenance margin, bps. Must be ≤ 5000 so initial margin ≤ 100%.
    pub vol_max_bps: u16,
}

#[program]
pub mod blocks_perps {
    use super::*;

    pub fn init_market(ctx: Context<InitMarket>, params: MarketParams) -> Result<()> {
        let mut params = params;
        // All vol fields zero means "not supplied": apply the defaults.
        if params.vol_base_bps == 0 && params.vol_k == 0 && params.vol_min_bps == 0 && params.vol_max_bps == 0 {
            params.vol_base_bps = DEFAULT_VOL_BASE_BPS;
            params.vol_k = DEFAULT_VOL_K;
            params.vol_min_bps = DEFAULT_VOL_MIN_BPS;
            params.vol_max_bps = DEFAULT_VOL_MAX_BPS;
        }
        validate_params(&params)?;
        let feed_value = ctx.accounts.feed.value;
        let feed_round = ctx.accounts.feed.round;
        let m = &mut ctx.accounts.market;
        m.admin = ctx.accounts.admin.key();
        m.feed = ctx.accounts.feed.key();
        m.usdc_mint = ctx.accounts.usdc_mint.key();
        m.vault = ctx.accounts.vault.key();
        m.params = params;
        m.last_funding_ts = Clock::get()?.unix_timestamp;
        m.cum_funding = 0;
        m.last_funding_rate = 0;
        m.oi_long = 0;
        m.oi_short = 0;
        m.units_long = 0;
        m.units_short = 0;
        m.cumw_long = 0;
        m.cumw_short = 0;
        m.total_collateral = 0;
        m.lp_shares = 0;
        m.bump = ctx.bumps.market;
        // Seed the volatility ring with the current index value.
        m.vol_obs = [0; VOL_WINDOW];
        m.vol_obs[0] = feed_value;
        m.vol_head = 1;
        m.vol_count = 1;
        m.vol_last_round = feed_round;
        // New markets start with the cap at the param; `sync_leverage_cap` lowers it to the tile's opacity.
        m.leverage_cap = m.params.max_leverage;
        m.fees_accrued = 0;
        Ok(())
    }

    /// Hand this market's admin to a new key, normally a Squads v4 vault PDA. See keepers/src/handover.ts.
    pub fn set_admin(ctx: Context<AdminMarket>, new_admin: Pubkey) -> Result<()> {
        require!(new_admin != Pubkey::default(), PerpError::BadParams);
        ctx.accounts.market.admin = new_admin;
        Ok(())
    }

    pub fn set_params(ctx: Context<AdminMarket>, params: MarketParams) -> Result<()> {
        validate_params(&params)?;
        ctx.accounts.market.params = params;
        Ok(())
    }

    /// Admin creates the insurance fund (state PDA + USDC token account owned by the market PDA).
    pub fn init_insurance(ctx: Context<InitInsurance>) -> Result<()> {
        let ins = &mut ctx.accounts.insurance;
        ins.market = ctx.accounts.market.key();
        ins.token_account = ctx.accounts.insurance_vault.key();
        ins.bump = ctx.bumps.insurance;
        ins.deposited = 0;
        ins.covered = 0;
        ins.bad_debt = 0;
        Ok(())
    }

    /// Permissionless top-up of the insurance fund (admin funding, donations, etc.).
    pub fn fund_insurance(ctx: Context<FundInsurance>, amount: u64) -> Result<()> {
        require!(amount > 0, PerpError::ZeroAmount);
        token::transfer(
            CpiContext::new(ctx.accounts.token_program.key(), Transfer {
                from: ctx.accounts.funder_usdc.to_account_info(),
                to: ctx.accounts.insurance_vault.to_account_info(),
                authority: ctx.accounts.funder.to_account_info(),
            }),
            amount,
        )?;
        let ins = &mut ctx.accounts.insurance;
        ins.deposited += amount;
        let balance = ctx.accounts.insurance_vault.amount + amount;
        emit!(InsuranceFunded {
            market: ctx.accounts.market.key(),
            funder: ctx.accounts.funder.key(),
            amount,
            balance,
            bad_debt: ins.bad_debt,
        });
        Ok(())
    }

    // ---------------- LP ----------------

    pub fn deposit_lp(ctx: Context<LpCtx>, amount: u64) -> Result<()> {
        require!(amount > 0, PerpError::ZeroAmount);
        // P1: no LP ops while the feed is paused or stale (NAV would use a stale price).
        require!(feed_usable(&ctx.accounts.feed, Clock::get()?.unix_timestamp), PerpError::FeedUnusable);
        let nav = lp_nav(&ctx.accounts.market, &ctx.accounts.feed, ctx.accounts.vault.amount)?;
        let total = ctx.accounts.market.lp_shares;
        let shares = if total == 0 || nav <= 0 {
            amount as u128
        } else {
            amount as u128 * total / nav as u128
        };
        token::transfer(ctx.accounts.user_to_vault(), amount)?;
        let m = &mut ctx.accounts.market;
        m.lp_shares += shares;
        let lp = &mut ctx.accounts.lp;
        lp.owner = ctx.accounts.owner.key();
        lp.market = m.key();
        lp.shares += shares;
        lp.last_deposit_ts = Clock::get()?.unix_timestamp;
        Ok(())
    }

    pub fn withdraw_lp(ctx: Context<LpCtx>, shares: u128) -> Result<()> {
        require!(shares > 0 && shares <= ctx.accounts.lp.shares, PerpError::ZeroAmount);
        require!(Clock::get()?.unix_timestamp >= ctx.accounts.lp.last_deposit_ts + LP_COOLDOWN_SECS, PerpError::LpCooldown);
        // P1: no LP exits at a stale price while the feed is paused.
        require!(feed_usable(&ctx.accounts.feed, Clock::get()?.unix_timestamp), PerpError::FeedUnusable);
        let nav = lp_nav(&ctx.accounts.market, &ctx.accounts.feed, ctx.accounts.vault.amount)?;
        require!(nav > 0, PerpError::VaultInsolvent);
        let m = &ctx.accounts.market;
        let amount = (shares * nav as u128 / m.lp_shares) as u64;
        // Reserve is computed on-chain from open interest; no admin can overwrite it (paper 13 lesson).
        let reserve = m.oi_long.max(m.oi_short) as u128 * LP_RESERVE_BPS as u128 / 10_000;
        require!((nav as u128).saturating_sub(amount as u128) >= reserve, PerpError::LpLocked);
        transfer_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.user_usdc,
                            &ctx.accounts.token_program, amount)?;
        ctx.accounts.market.lp_shares -= shares;
        ctx.accounts.lp.shares -= shares;
        Ok(())
    }

    // ---------------- trading ----------------

    pub fn open_position(ctx: Context<OpenPosition>, is_long: bool, collateral: u64, leverage: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let feed = &ctx.accounts.feed;
        require!(feed_usable(&feed, now), PerpError::FeedUnusable);
        sync_vol(&mut ctx.accounts.market, feed);
        let m = &ctx.accounts.market;
        // Initial margin = 2 × dynamic maintenance, so the leverage cap is 1 / IM (capped by params).
        require!(leverage >= 1 && leverage <= max_leverage_for(maint_bps_now(m), m.params.max_leverage), PerpError::Leverage);
        // Tile opacity cap (see sync_leverage_cap). Stricter of the param and the synced cap.
        require!(leverage <= enforced_leverage_cap(m.params.max_leverage, m.leverage_cap), PerpError::LeverageCapExceeded);
        require!(collateral >= 1_000_000, PerpError::ZeroAmount); // min $1

        let size = collateral.checked_mul(leverage as u64).ok_or(PerpError::Overflow)?;
        let (side_oi, other_oi) = if is_long { (m.oi_long, m.oi_short) } else { (m.oi_short, m.oi_long) };
        gate_open(m, feed, ctx.accounts.vault.amount, is_long, size)?;

        // P1: contrarian bonus only if this side is STILL the smaller (or equal) side after the trade.
        let fee = if side_oi + size <= other_oi { 0 } else { size * TAKER_FEE_BPS / 10_000 };
        let entry = mark_price(feed.value, m.oi_long + if is_long { size } else { 0 },
                               m.oi_short + if is_long { 0 } else { size }, m.params.skew_premium_bps);

        token::transfer(ctx.accounts.trader_to_vault(), collateral)?;

        let m = &mut ctx.accounts.market;
        let units = size as u128 * PRICE_SCALE / entry.max(1) as u128;
        let cum = m.cum_funding;
        add_to_market(m, is_long, size, units, cum);
        let net_collateral = collateral - fee; // fee stays in the vault → LPs
        m.total_collateral += net_collateral;
        m.fees_accrued = m.fees_accrued.checked_add(fee).ok_or(PerpError::Overflow)?;

        let p = &mut ctx.accounts.position;
        p.owner = ctx.accounts.owner.key();
        p.market = m.key();
        p.is_long = is_long;
        p.size = size;
        p.entry = entry;
        p.collateral = net_collateral;
        p.cum_entry = cum;
        p.opened_at = now;
        p.bump = ctx.bumps.position;
        emit!(PositionOpened { market: m.key(), owner: p.owner, is_long, size, entry, collateral: net_collateral, fee });
        Ok(())
    }

    /// Private position: size and entry are NOT stored; the position keeps only
    /// `commit = sha256(size || entry || salt || owner)`, its collateral, its side and a public
    /// size bucket. Aggregate OI and the side/LP caps use the bucket (size rounded UP to 1000 USDC).
    ///
    /// Why this is weaker than it sounds, so nobody relies on more than it gives:
    /// - Size is `collateral × leverage`, and both are public instruction arguments. The transaction
    ///   log already shows the size. The commitment only hides it from anyone reading account state.
    /// - The entry price is computed on-chain from public OI, so it is also recomputable by anyone.
    /// - `salt` is passed in the clear (the program must hash it at open to bind the commitment to the
    ///   on-chain entry, so the trader cannot later claim a different entry). Anyone can recompute the
    ///   commitment from public data. The salt therefore adds no secrecy in this design.
    /// - The public size bucket is a public aggregate that bounds the true size from above.
    /// - Liquidation of a private position uses bucket-based equity (same units as the aggregates),
    ///   so keepers can liquidate without learning the exact size. Bucket equity is conservative
    ///   (bucket ≥ size). On close the trader's exact payout is paid, so LP NAV carries a small
    ///   estimation error of at most (bucket − size) × price move per private position until it closes.
    /// - The arguments `collateral` and `leverage` are public, so the opened position's notional
    ///   is never hidden from the chain itself.
    ///
    /// Instruction takes the salt as a plain argument (not `commit_hash`) because the program binds
    /// the commitment to the entry it computes on-chain; the trader cannot know that entry reliably
    /// before submitting.
    pub fn open_position_private(
        ctx: Context<OpenPositionPrivate>,
        salt: [u8; 32],
        is_long: bool,
        collateral: u64,
        leverage: u8,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let feed = &ctx.accounts.feed;
        require!(feed_usable(&feed, now), PerpError::FeedUnusable);
        sync_vol(&mut ctx.accounts.market, feed);
        let m = &ctx.accounts.market;
        require!(leverage >= 1 && leverage <= max_leverage_for(maint_bps_now(m), m.params.max_leverage), PerpError::Leverage);
        // Tile opacity cap (see sync_leverage_cap). Stricter of the param and the synced cap.
        require!(leverage <= enforced_leverage_cap(m.params.max_leverage, m.leverage_cap), PerpError::LeverageCapExceeded);
        require!(collateral >= 1_000_000, PerpError::ZeroAmount);

        let size = collateral.checked_mul(leverage as u64).ok_or(PerpError::Overflow)?;
        // Caps and aggregate OI use the bucket (rounded up), so private size cannot bypass caps.
        let bucket = round_up_bucket(size);
        let (side_oi, other_oi) = if is_long { (m.oi_long, m.oi_short) } else { (m.oi_short, m.oi_long) };
        gate_open(m, feed, ctx.accounts.vault.amount, is_long, bucket)?;

        let fee = if side_oi + bucket <= other_oi { 0 } else { size * TAKER_FEE_BPS / 10_000 };
        let entry = mark_price(feed.value, m.oi_long + if is_long { bucket } else { 0 },
                               m.oi_short + if is_long { 0 } else { bucket }, m.params.skew_premium_bps);
        let units = bucket as u128 * PRICE_SCALE / entry.max(1) as u128;
        let cum = m.cum_funding;
        let owner_key = ctx.accounts.owner.key();
        let commit = commitment(size, entry, &salt, &owner_key);

        token::transfer(ctx.accounts.trader_to_vault(), collateral)?;

        let m = &mut ctx.accounts.market;
        add_to_market(m, is_long, bucket, units, cum);
        let net_collateral = collateral - fee;
        m.total_collateral += net_collateral;
        m.fees_accrued = m.fees_accrued.checked_add(fee).ok_or(PerpError::Overflow)?;

        let p = &mut ctx.accounts.position;
        p.owner = owner_key;
        p.market = m.key();
        p.is_long = is_long;
        p.size = 0; // hidden: exact size is only in the commitment
        p.entry = 0; // hidden
        p.collateral = net_collateral;
        p.cum_entry = cum;
        p.opened_at = now;
        p.bump = ctx.bumps.position;
        p.is_private = true;
        p.commit = commit;
        p.size_bucket = bucket;
        p.units = units;
        emit!(PrivatePositionOpened { market: m.key(), owner: owner_key, is_long, collateral: net_collateral, fee });
        Ok(())
    }

    /// Private close: the owner reveals (size, entry, salt). The program checks the commitment and that
    /// the revealed size rounds up to the stored bucket, then settles with the exact size and entry.
    /// A wrong reveal fails with `CommitMismatch`, so entry cannot be altered after open.
    pub fn close_position_private(ctx: Context<ClosePositionPrivate>, size: u64, entry: u64, salt: [u8; 32]) -> Result<()> {
        let feed = &ctx.accounts.feed;
        require!(feed_usable(&feed, Clock::get()?.unix_timestamp), PerpError::FeedUnusable);
        let m = &ctx.accounts.market;
        let p = &ctx.accounts.position;
        require!(commitment(size, entry, &salt, &p.owner) == p.commit, PerpError::CommitMismatch);
        require!(round_up_bucket(size) == p.size_bucket, PerpError::CommitMismatch);

        let mark = mark_price(feed.value, m.oi_long, m.oi_short, m.params.skew_premium_bps);
        let pl = pnl(p.is_long, size, entry, mark);
        let owed = funding_owed(p.is_long, size, m.cum_funding, p.cum_entry);
        let fee = (size * TAKER_FEE_BPS / 10_000) as i128;
        let eq = equity(p.collateral, pl, owed) - fee;
        let payout = if eq > 0 { (eq as u64).min(ctx.accounts.vault.amount) } else { 0 };

        let (is_long, bucket, units, cum_entry, coll) = (p.is_long, p.size_bucket, p.units, p.cum_entry, p.collateral);
        let m = &mut ctx.accounts.market;
        m.fees_accrued = m.fees_accrued.checked_add(fee as u64).ok_or(PerpError::Overflow)?;
        remove_from_market(&mut ctx.accounts.market, is_long, bucket, units, cum_entry, coll);
        if payout > 0 {
            transfer_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.owner_usdc,
                                &ctx.accounts.token_program, payout)?;
        }
        // Deliberately no pnl/funding/mark in the event: that would leak the private trade.
        emit!(PrivatePositionClosed { market: ctx.accounts.market.key(), owner: ctx.accounts.owner.key(), payout });
        Ok(())
    }

    pub fn close_position(ctx: Context<ClosePosition>) -> Result<()> {
        let feed = &ctx.accounts.feed;
        // P1: a paused feed holds the last good price; closing at it would let traders escape a crash.
        require!(feed_usable(&feed, Clock::get()?.unix_timestamp), PerpError::FeedUnusable);
        let m = &ctx.accounts.market;
        let p = &ctx.accounts.position;
        let mark = mark_price(feed.value, m.oi_long, m.oi_short, m.params.skew_premium_bps);
        let pl = pnl(p.is_long, p.size, p.entry, mark);
        let owed = funding_owed(p.is_long, p.size, m.cum_funding, p.cum_entry);
        let fee = (p.size * TAKER_FEE_BPS / 10_000) as i128;
        let eq = equity(p.collateral, pl, owed) - fee;
        let payout = if eq > 0 { (eq as u64).min(ctx.accounts.vault.amount) } else { 0 };

        let (size, units, cum_entry, coll, is_long) = (p.size, p.size as u128 * PRICE_SCALE / p.entry.max(1) as u128, p.cum_entry, p.collateral, p.is_long);
        // the close fee stays in the vault; accrue it for royalty routing
        let m = &mut ctx.accounts.market;
        m.fees_accrued = m.fees_accrued.checked_add(fee as u64).ok_or(PerpError::Overflow)?;
        remove_from_market(&mut ctx.accounts.market, is_long, size, units, cum_entry, coll);
        if payout > 0 {
            transfer_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.owner_usdc,
                                &ctx.accounts.token_program, payout)?;
        }
        emit!(PositionClosed { market: ctx.accounts.market.key(), owner: ctx.accounts.owner.key(), mark, pnl: pl as i64, funding: owed as i64, payout });
        Ok(())
    }

    /// Permissionless: applies all whole funding periods since the last crank.
    pub fn crank_funding(ctx: Context<Crank>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let feed = &ctx.accounts.feed;
        let m = &mut ctx.accounts.market;
        sync_vol(m, feed);
        let iv = m.params.funding_interval_secs;
        let periods = (now - m.last_funding_ts) / iv;
        require!(periods >= 1, PerpError::TooEarly);
        let mark = mark_price(feed.value, m.oi_long, m.oi_short, m.params.skew_premium_bps);
        // Express the annual carry per *real* funding interval.
        let per_year = (365 * 24 * 3600 / iv).max(1) as i128;
        let rate = funding_rate(feed.value, mark, m.params.kappa_bps, m.params.iota_bps, m.params.gamma_bps,
                                feed.yield_bps, m.params.usdc_rate_bps, per_year);
        let applied = periods.min(MAX_CATCHUP_PERIODS);
        m.cum_funding += rate * applied as i128;
        m.last_funding_rate = rate as i64;
        m.last_funding_ts += periods * iv;
        emit!(FundingApplied { market: m.key(), rate: rate as i64, periods: applied as u32, mark, index: feed.value, yield_bps: feed.yield_bps });
        Ok(())
    }

    /// Permissionless partial liquidation.
    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        let feed = &ctx.accounts.feed;
        // P3: never liquidate on a paused or stale price.
        require!(feed_usable(&feed, Clock::get()?.unix_timestamp), PerpError::FeedUnusable);
        sync_vol(&mut ctx.accounts.market, feed);
        let m = &ctx.accounts.market;
        let p = &ctx.accounts.position;
        let maint_bps = maint_bps_now(m);
        let mark = mark_price(feed.value, m.oi_long, m.oi_short, m.params.skew_premium_bps);
        let pl = pnl(p.is_long, p.size, p.entry, mark);
        let owed = funding_owed(p.is_long, p.size, m.cum_funding, p.cum_entry);
        let eq = equity(p.collateral, pl, owed);
        let maint = (p.size as u128 * maint_bps as u128 / 10_000) as i128;
        require!(eq < maint, PerpError::Healthy);

        let step = (p.size * LIQ_STEP_BPS / 10_000).max(1);
        let full = eq <= 0 || step >= p.size || p.size - step < 1_000_000;
        let closed = if full { p.size } else { step };
        // Total fee, capped by positive equity. Split: insurance share, then keeper.
        let fee_total = (closed * LIQ_FEE_BPS / 10_000).min(eq.max(0) as u64);
        let (keeper_fee, ins_cut) = split_liq_fee(fee_total, m.params.insurance_share_bps);
        // Bad debt only exists when the whole position is underwater (which forces `full`).
        let shortfall = (-eq).max(0) as u64;
        let ins_before = ctx.accounts.insurance_vault.amount;
        let (covered, bad_debt) = cover_shortfall(shortfall, ins_before + ins_cut);

        let is_long = p.is_long;
        let units_closed = closed as u128 * PRICE_SCALE / p.entry.max(1) as u128;
        let (old_size, old_coll, old_cum) = (p.size, p.collateral, p.cum_entry);
        // Realise all funding + the closed share of PnL into collateral.
        let realised = p.collateral as i128 - owed + pl * closed as i128 / p.size as i128 - fee_total as i128;

        let m = &mut ctx.accounts.market;
        // remove whole position from aggregates, then re-add the remainder
        remove_from_market(m, is_long, old_size, old_size as u128 * PRICE_SCALE / ctx.accounts.position.entry.max(1) as u128, old_cum, old_coll);
        if !full && realised > 0 {
            let rem = old_size - closed;
            let units_rem = (old_size as u128 * PRICE_SCALE / ctx.accounts.position.entry.max(1) as u128) - units_closed;
            let cum = m.cum_funding;
            add_to_market(m, is_long, rem, units_rem, cum);
            m.total_collateral += realised as u64;
            let p = &mut ctx.accounts.position;
            p.size = rem;
            p.collateral = realised as u64;
            p.cum_entry = cum;
        } else {
            // Fully liquidated: any leftover equity stays in the vault and is absorbed by LP NAV.
            let p = &mut ctx.accounts.position;
            p.size = 0;
            p.collateral = 0;
        }
        if keeper_fee > 0 {
            transfer_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.keeper_usdc,
                                &ctx.accounts.token_program, keeper_fee)?;
        }
        if ins_cut > 0 {
            transfer_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.insurance_vault,
                                &ctx.accounts.token_program, ins_cut)?;
        }
        if covered > 0 {
            // Fund tops up the vault so LP NAV is only hit by `bad_debt`.
            transfer_from_vault(&ctx.accounts.market, &ctx.accounts.insurance_vault, &ctx.accounts.vault,
                                &ctx.accounts.token_program, covered)?;
        }
        let ins = &mut ctx.accounts.insurance;
        ins.deposited += ins_cut;
        ins.covered += covered;
        ins.bad_debt += bad_debt;
        emit!(Liquidated {
            market: ctx.accounts.market.key(),
            owner: ctx.accounts.position.owner,
            closed,
            full,
            keeper_fee,
            maint_bps,
            insurance_cut: ins_cut,
            shortfall,
            covered,
            bad_debt,
            insurance_balance: ins_before + ins_cut - covered,
        });
        Ok(())
    }

    /// Permissionless liquidation of a PRIVATE position. Full close only (no partial steps: the
    /// exact size needed for a partial step is hidden). Equity uses bucket accounting, the same units
    /// as the aggregates, so the keeper never needs the revealed size or entry.
    pub fn liquidate_private(ctx: Context<LiquidatePrivate>) -> Result<()> {
        let feed = &ctx.accounts.feed;
        require!(feed_usable(&feed, Clock::get()?.unix_timestamp), PerpError::FeedUnusable);
        sync_vol(&mut ctx.accounts.market, feed);
        let m = &ctx.accounts.market;
        let p = &ctx.accounts.position;
        let maint_bps = maint_bps_now(m);
        let mark = mark_price(feed.value, m.oi_long, m.oi_short, m.params.skew_premium_bps);
        let bucket = p.size_bucket;
        let units = p.units;
        let mark_value = units as i128 * mark as i128 / PRICE_SCALE as i128;
        let pl = if p.is_long { mark_value - bucket as i128 } else { bucket as i128 - mark_value };
        let owed = funding_owed(p.is_long, bucket, m.cum_funding, p.cum_entry);
        let eq = equity(p.collateral, pl, owed);
        let maint = (bucket as u128 * maint_bps as u128 / 10_000) as i128;
        require!(eq < maint, PerpError::Healthy);

        let fee_total = (bucket * LIQ_FEE_BPS / 10_000).min(eq.max(0) as u64);
        let (keeper_fee, ins_cut) = split_liq_fee(fee_total, m.params.insurance_share_bps);
        let shortfall = (-eq).max(0) as u64;
        let ins_before = ctx.accounts.insurance_vault.amount;
        let (covered, bad_debt) = cover_shortfall(shortfall, ins_before + ins_cut);

        let (is_long, cum_entry, collateral) = (p.is_long, p.cum_entry, p.collateral);
        let owner = p.owner;
        let m = &mut ctx.accounts.market;
        remove_from_market(m, is_long, bucket, units, cum_entry, collateral);
        let p = &mut ctx.accounts.position;
        p.size_bucket = 0;
        p.units = 0;
        p.collateral = 0;

        if keeper_fee > 0 {
            transfer_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.keeper_usdc,
                                &ctx.accounts.token_program, keeper_fee)?;
        }
        if ins_cut > 0 {
            transfer_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.insurance_vault,
                                &ctx.accounts.token_program, ins_cut)?;
        }
        if covered > 0 {
            transfer_from_vault(&ctx.accounts.market, &ctx.accounts.insurance_vault, &ctx.accounts.vault,
                                &ctx.accounts.token_program, covered)?;
        }
        let ins = &mut ctx.accounts.insurance;
        ins.deposited += ins_cut;
        ins.covered += covered;
        ins.bad_debt += bad_debt;
        emit!(PrivateLiquidated {
            market: ctx.accounts.market.key(),
            owner,
            keeper_fee,
            maint_bps,
            insurance_cut: ins_cut,
            shortfall,
            covered,
            bad_debt,
            insurance_balance: ins_before + ins_cut - covered,
        });
        Ok(())
    }

    /// Owner reclaims the rent of a fully liquidated (size 0) position account.
    /// Private positions have size 0 by design, so the size_bucket check also has to pass: an open
    /// private position cannot be reaped (that would drop its collateral from the aggregates).
    /// Creates the perps-owned USDC account that carries royalty funds to blocks_shield.
    pub fn init_royalty_out(_ctx: Context<InitRoyaltyOut>) -> Result<()> {
        Ok(())
    }

    /// Permissionless: routes ROYALTY_SHARE_BPS of the accrued taker fees into the shield's royalty
    /// pool for the current epoch. The share moves out of the LP vault, so LP NAV drops by the same
    /// amount. Accrued fees are reset to zero after routing.
    pub fn route_royalties(ctx: Context<RouteRoyalties>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let epoch = royalty_epoch(now).ok_or(PerpError::Overflow)?;
        let market_key = ctx.accounts.market.key();
        require_keys_eq!(ctx.accounts.feed.key(), ctx.accounts.market.feed, PerpError::BadOpacity);
        let routed = royalty_split(ctx.accounts.market.fees_accrued, ROYALTY_SHARE_BPS);
        require!(routed > 0, PerpError::ZeroAmount);
        // Royalties come out of LP capital: never route below the open-interest reserve that
        // withdraw_lp enforces, so a royalty sweep can't leave the vault unable to pay winners.
        let nav = lp_nav(&ctx.accounts.market, &ctx.accounts.feed, ctx.accounts.vault.amount)?;
        let reserve = ctx.accounts.market.oi_long.max(ctx.accounts.market.oi_short) as i128
            * LP_RESERVE_BPS as i128 / 10_000;
        require!(nav - routed as i128 >= reserve, PerpError::LpLocked);

        // 1. move the share from the LP vault into the perps-owned royalty account
        transfer_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.royalty_out,
                            &ctx.accounts.token_program, routed)?;

        // 2. top up the funder PDA so it can pay rent for the shield's epoch account (caller pays)
        let funder_info = ctx.accounts.royalty_funder.to_account_info();
        if funder_info.lamports() < FUNDER_RENT_TOPUP {
            anchor_lang::system_program::transfer(
                CpiContext::new(ctx.accounts.system_program.key(), anchor_lang::system_program::Transfer {
                    from: ctx.accounts.payer.to_account_info(),
                    to: funder_info.clone(),
                }),
                FUNDER_RENT_TOPUP,
            )?;
        }

        // 3. CPI into blocks_shield::fund_royalties, signed by the funder PDA
        let funder_seeds: &[&[u8]] = &[ROYALTY_FUNDER_SEED, market_key.as_ref(), &[ctx.bumps.royalty_funder]];
        let disc = hashv(&[b"global:fund_royalties"]).to_bytes();
        let mut data = Vec::with_capacity(8 + 4 + 8);
        data.extend_from_slice(&disc[..8]);
        data.extend_from_slice(&epoch.to_le_bytes());
        data.extend_from_slice(&routed.to_le_bytes());
        use anchor_lang::solana_program::instruction::{AccountMeta, Instruction};
        let ix = Instruction {
            program_id: SHIELD_PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(funder_info.key(), true),
                AccountMeta::new_readonly(ctx.accounts.feed.key(), false),
                AccountMeta::new(ctx.accounts.pool.key(), false),
                AccountMeta::new(ctx.accounts.royalty_vault.key(), false),
                AccountMeta::new(ctx.accounts.royalty_out.key(), false),
                AccountMeta::new(ctx.accounts.epoch_totals.key(), false),
                AccountMeta::new_readonly(ctx.accounts.token_program.key(), false),
                AccountMeta::new_readonly(ctx.accounts.system_program.key(), false),
            ],
            data,
        };
        anchor_lang::solana_program::program::invoke_signed(&ix, &[
            ctx.accounts.shield_program.to_account_info(),
            funder_info.clone(),
            ctx.accounts.feed.to_account_info(),
            ctx.accounts.pool.to_account_info(),
            ctx.accounts.royalty_vault.to_account_info(),
            ctx.accounts.royalty_out.to_account_info(),
            ctx.accounts.epoch_totals.to_account_info(),
            ctx.accounts.token_program.to_account_info(),
            ctx.accounts.system_program.to_account_info(),
        ], &[funder_seeds])?;

        ctx.accounts.market.fees_accrued = 0;
        emit!(RoyaltiesRouted { market: market_key, epoch, amount: routed });
        Ok(())
    }

    pub fn reap_position(_ctx: Context<Reap>) -> Result<()> {
        Ok(())
    }

    /// Permissionless: copies the tile's on-chain opacity cap from blocks_shield into the market.
    /// The enforced cap is min(params.max_leverage, opacity.leverage_cap), so it can only tighten.
    /// The cap is only as fresh as the last call: anyone must call this after blocks_shield changes
    /// the Opacity account. Until then the old cap stays in force, including a looser one.
    pub fn sync_leverage_cap(ctx: Context<SyncLeverageCap>) -> Result<()> {
        let opacity = &ctx.accounts.opacity;
        // 1. Written by blocks_shield (owner check). Without it anyone could fake a cap of 255.
        require_keys_eq!(*opacity.owner, SHIELD_PROGRAM_ID, PerpError::BadOpacity);
        // 2. It is this feed's Opacity PDA, not some other account the shield program owns.
        let (expected, _) = Pubkey::find_program_address(&[OPACITY_SEED, ctx.accounts.market.feed.as_ref()], &SHIELD_PROGRAM_ID);
        require_keys_eq!(opacity.key(), expected, PerpError::BadOpacity);
        // 3. Discriminator and layout, then the feed field must match the market's feed.
        let data = opacity.try_borrow_data()?;
        let (feed, opacity_cap) = parse_opacity(&data, &OPACITY_DISC).ok_or(PerpError::BadOpacity)?;
        require!(feed == ctx.accounts.market.feed.to_bytes(), PerpError::BadOpacity);
        drop(data);

        let m = &mut ctx.accounts.market;
        m.leverage_cap = enforced_leverage_cap(m.params.max_leverage, opacity_cap);
        emit!(LeverageCapSynced { market: m.key(), opacity_cap, leverage_cap: m.leverage_cap });
        Ok(())
    }
}

// ---------------- helpers ----------------

fn validate_params(p: &MarketParams) -> Result<()> {
    require!(p.max_leverage >= 1 && p.max_leverage <= 10, PerpError::BadParams);
    require!(p.funding_interval_secs > 0, PerpError::BadParams);
    require!(p.insurance_share_bps <= 10_000, PerpError::BadParams);
    require!(p.vol_min_bps >= 1 && p.vol_min_bps <= p.vol_base_bps, PerpError::BadParams);
    require!(p.vol_base_bps <= p.vol_max_bps && p.vol_max_bps <= 5_000, PerpError::BadParams);
    Ok(())
}

/// Position commitment: sha256(size_le || entry_le || salt || owner).
pub fn commitment(size: u64, entry: u64, salt: &[u8; 32], owner: &Pubkey) -> [u8; 32] {
    hashv(&[&size.to_le_bytes()[..], &entry.to_le_bytes()[..], &salt[..], owner.as_ref()]).to_bytes()
}

/// Appends the ring-buffer entry for the feed's current round. A no-op if the round is unchanged.
/// Called from every instruction that reads the feed, so the window tracks rounds without a
/// separate crank. The ring stores feed values only (no OHLC), see `math::annual_sigma_bps`.
fn sync_vol(m: &mut Market, feed: &Feed) {
    ring_push(&mut m.vol_obs, &mut m.vol_count, &mut m.vol_head, &mut m.vol_last_round, feed.value, feed.round);
}

/// Pushes (value, round) into the volatility ring unless `round` equals the last pushed round.
fn ring_push(obs: &mut [u64; VOL_WINDOW], count: &mut u8, head: &mut u8, last_round: &mut u64, value: u64, round: u64) {
    if *count > 0 && round == *last_round {
        return;
    }
    let h = *head as usize % VOL_WINDOW;
    obs[h] = value;
    *head = ((h + 1) % VOL_WINDOW) as u8;
    *count = (*count as usize + 1).min(VOL_WINDOW) as u8;
    *last_round = round;
}

/// Live dynamic maintenance margin in bps, from the current ring buffer.
fn maint_bps_now(m: &Market) -> u64 {
    let (win, n) = ordered_window(&m.vol_obs, m.vol_count as usize, m.vol_head as usize);
    let sigma = annual_sigma_bps(&win[..n], PERIODS_PER_YEAR_MONTHLY);
    dynamic_maint_bps(sigma, m.params.vol_base_bps, m.params.vol_k, m.params.vol_min_bps, m.params.vol_max_bps)
}

/// Shared open gate: side cap and LP capacity, both checked against `add` (public or bucketed size).
fn gate_open(m: &Market, feed: &Feed, vault_amount: u64, is_long: bool, add: u64) -> Result<()> {
    let side_oi = if is_long { m.oi_long } else { m.oi_short };
    let new_oi = side_oi.checked_add(add).ok_or(PerpError::Overflow)?;
    require!(new_oi <= m.params.oi_cap_side, PerpError::SideCapReached);
    // P2: open interest can never outgrow the LP capital that backs it.
    let nav = lp_nav(m, feed, vault_amount)?;
    require!(new_oi as i128 <= nav.max(0) * LP_OI_MULT, PerpError::LpCapacity);
    Ok(())
}

fn add_to_market(m: &mut Market, is_long: bool, size: u64, units: u128, cum: i128) {
    if is_long {
        m.oi_long += size;
        m.units_long += units;
        m.cumw_long += cum * size as i128;
    } else {
        m.oi_short += size;
        m.units_short += units;
        m.cumw_short += cum * size as i128;
    }
}

fn remove_from_market(m: &mut Market, is_long: bool, size: u64, units: u128, cum_entry: i128, collateral: u64) {
    if is_long {
        m.oi_long = m.oi_long.saturating_sub(size);
        m.units_long = m.units_long.saturating_sub(units);
        m.cumw_long -= cum_entry * size as i128;
    } else {
        m.oi_short = m.oi_short.saturating_sub(size);
        m.units_short = m.units_short.saturating_sub(units);
        m.cumw_short -= cum_entry * size as i128;
    }
    m.total_collateral = m.total_collateral.saturating_sub(collateral);
}

/// LP net asset value = vault − trader collateral − traders' net unrealised claim (PnL − funding owed).
/// Insurance fund tokens live in a separate account and are NOT part of LP NAV.
pub fn lp_nav(m: &Market, feed: &Feed, vault_amount: u64) -> Result<i128> {
    let mark = mark_price(feed.value, m.oi_long, m.oi_short, m.params.skew_premium_bps) as i128;
    let long_pnl = m.units_long as i128 * mark / PRICE_SCALE as i128 - m.oi_long as i128;
    let short_pnl = m.oi_short as i128 - m.units_short as i128 * mark / PRICE_SCALE as i128;
    let long_owed = (m.cum_funding * m.oi_long as i128 - m.cumw_long) / RATE;
    let short_owed = -((m.cum_funding * m.oi_short as i128 - m.cumw_short) / RATE);
    let traders_claim = long_pnl + short_pnl - long_owed - short_owed;
    Ok(vault_amount as i128 - m.total_collateral as i128 - traders_claim)
}

/// Signed transfer out of a market-owned token account (the market PDA is the authority).
/// Used for the trading vault and for the insurance vault alike.
fn transfer_from_vault<'info>(
    market: &Box<Account<'info, Market>>,
    vault: &Box<Account<'info, TokenAccount>>,
    to: &Box<Account<'info, TokenAccount>>,
    token_program: &Program<'info, Token>,
    amount: u64,
) -> Result<()> {
    let feed = market.feed;
    let seeds: &[&[u8]] = &[MARKET_SEED, feed.as_ref(), &[market.bump]];
    let signer = &[seeds];
    token::transfer(
        CpiContext::new_with_signer(
            token_program.key(),
            Transfer { from: vault.to_account_info(), to: to.to_account_info(), authority: market.to_account_info() },
            signer,
        ),
        amount,
    )
}

// ---------------- state ----------------

#[account]
pub struct Market {
    pub admin: Pubkey,
    pub feed: Pubkey,
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub params: MarketParams,
    pub last_funding_ts: i64,
    /// cumulative funding per unit notional, RATE (1e9) scale
    pub cum_funding: i128,
    pub last_funding_rate: i64,
    pub oi_long: u64,
    pub oi_short: u64,
    /// Σ size/entry (PRICE_SCALE) per side → exact aggregate PnL
    pub units_long: u128,
    pub units_short: u128,
    /// Σ size × cum_entry per side → exact aggregate funding owed
    pub cumw_long: i128,
    pub cumw_short: i128,
    pub total_collateral: u64,
    pub lp_shares: u128,
    pub bump: u8,
    // ---- added in v2 ----
    /// Ring buffer of the last VOL_WINDOW feed values (one per round). Index `vol_head` is next to write.
    pub vol_obs: [u64; VOL_WINDOW],
    /// Number of valid entries in `vol_obs`, saturating at VOL_WINDOW.
    pub vol_count: u8,
    /// Next write index into `vol_obs`.
    pub vol_head: u8,
    /// Feed round of the most recent entry, used to detect a round change.
    pub vol_last_round: u64,
    // ---- added in v3 (opacity cap) ----
    /// Leverage cap last synced from blocks_shield's Opacity. Enforced cap = min(params.max_leverage, this).
    /// Starts at params.max_leverage. Only `sync_leverage_cap` writes it. Use `enforced_leverage_cap` to read.
    pub leverage_cap: u8,
    // ---- added in v4 (royalty routing) ----
    /// Taker fees collected since the last `route_royalties`. Routing takes ROYALTY_SHARE_BPS of this.
    pub fees_accrued: u64,
}
impl Market {
    // v2 adds 10 bytes of params and 240 + 1 + 1 + 8 bytes of ring buffer state. v3 adds 1 byte (leverage_cap).
    pub const SPACE: usize = 8 + 32 * 4 + (2 + 4 + 2 + 4 + 2 + 1 + 8 + 8 + 2 + 2 + 2 + 2 + 2) + 8 + 16 + 8 + 8 + 8 + 16 + 16 + 16 + 16 + 8 + 16 + 1 + 8 * VOL_WINDOW + 1 + 1 + 8 + 64 + 1 + 8;
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub is_long: bool,
    /// Exact notional. Always 0 for private positions (hidden in `commit`).
    pub size: u64,
    /// Entry price. Always 0 for private positions (hidden in `commit`).
    pub entry: u64,
    pub collateral: u64,
    pub cum_entry: i128,
    pub opened_at: i64,
    pub bump: u8,
    // ---- added in v2 (private positions; all unused for public ones) ----
    pub is_private: bool,
    /// sha256(size || entry || salt || owner), set at open for private positions.
    pub commit: [u8; 32],
    /// Public notional bucket (size rounded up to 1000 USDC). Used for OI and the caps. 0 when closed.
    pub size_bucket: u64,
    /// Σ-units contribution of this private position (bucket × PRICE_SCALE / entry). 0 when closed.
    pub units: u128,
}

#[account]
#[derive(InitSpace)]
pub struct LpPosition {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub shares: u128,
    pub last_deposit_ts: i64,
}

/// Per-market insurance fund. Its tokens sit in a separate USDC token account (`token_account`),
/// owned by the market PDA, so they are not counted in LP NAV.
#[account]
#[derive(InitSpace)]
pub struct InsuranceFund {
    pub market: Pubkey,
    pub token_account: Pubkey,
    pub bump: u8,
    /// Total USDC routed in (liquidation cuts and direct deposits).
    pub deposited: u64,
    /// Total bad debt paid out of the fund.
    pub covered: u64,
    /// Cumulative bad debt the fund could NOT cover (absorbed by LP NAV).
    pub bad_debt: u64,
}

// ---------------- contexts ----------------

#[derive(Accounts)]
pub struct InitMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    pub feed: Box<Account<'info, Feed>>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(init, payer = admin, space = Market::SPACE, seeds = [MARKET_SEED, feed.key().as_ref()], bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(init, payer = admin, seeds = [VAULT_SEED, market.key().as_ref()], bump,
              token::mint = usdc_mint, token::authority = market)]
    pub vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminMarket<'info> {
    pub admin: Signer<'info>,
    #[account(mut, has_one = admin)]
    pub market: Box<Account<'info, Market>>,
}

#[derive(Accounts)]
pub struct InitRoyaltyOut<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(has_one = admin, has_one = usdc_mint)]
    pub market: Box<Account<'info, Market>>,
    pub usdc_mint: Account<'info, Mint>,
    /// CHECK: PDA that signs the royalty CPI; holds no data.
    #[account(seeds = [ROYALTY_FUNDER_SEED, market.key().as_ref()], bump)]
    pub royalty_funder: UncheckedAccount<'info>,
    #[account(init, payer = admin, seeds = [ROYALTY_OUT_SEED, market.key().as_ref()], bump,
              token::mint = usdc_mint, token::authority = royalty_funder)]
    pub royalty_out: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RouteRoyalties<'info> {
    /// Pays the rent top-up for the funder PDA. Anyone may route.
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump, token::mint = market.usdc_mint, token::authority = market)]
    pub vault: Box<Account<'info, TokenAccount>>,
    /// CHECK: PDA signer of the royalty CPI.
    #[account(mut, seeds = [ROYALTY_FUNDER_SEED, market.key().as_ref()], bump)]
    pub royalty_funder: UncheckedAccount<'info>,
    #[account(mut, seeds = [ROYALTY_OUT_SEED, market.key().as_ref()], bump,
              token::mint = market.usdc_mint, token::authority = royalty_funder)]
    pub royalty_out: Box<Account<'info, TokenAccount>>,
    /// Must equal market.feed (checked in the handler); typed so the LP reserve check can mark to it.
    pub feed: Box<Account<'info, Feed>>,
    /// CHECK: blocks_shield's RoyaltyPool PDA; validated by blocks_shield.
    #[account(mut)]
    pub pool: UncheckedAccount<'info>,
    /// CHECK: blocks_shield's royalty vault; validated by blocks_shield.
    #[account(mut)]
    pub royalty_vault: UncheckedAccount<'info>,
    /// CHECK: blocks_shield's EpochTotals PDA for the current epoch; validated by blocks_shield.
    #[account(mut)]
    pub epoch_totals: UncheckedAccount<'info>,
    /// CHECK: the blocks_shield program; must be in the transaction for the CPI.
    #[account(address = SHIELD_PROGRAM_ID)]
    pub shield_program: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitInsurance<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(has_one = admin)]
    pub market: Box<Account<'info, Market>>,
    #[account(address = market.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(init, payer = admin, space = 8 + InsuranceFund::INIT_SPACE,
              seeds = [INSURANCE_SEED, market.key().as_ref()], bump)]
    pub insurance: Box<Account<'info, InsuranceFund>>,
    #[account(init, payer = admin, seeds = [INS_VAULT_SEED, market.key().as_ref()], bump,
              token::mint = usdc_mint, token::authority = market)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FundInsurance<'info> {
    pub funder: Signer<'info>,
    pub market: Box<Account<'info, Market>>,
    #[account(mut, has_one = market, seeds = [INSURANCE_SEED, market.key().as_ref()], bump)]
    pub insurance: Box<Account<'info, InsuranceFund>>,
    #[account(mut, seeds = [INS_VAULT_SEED, market.key().as_ref()], bump,
              token::mint = market.usdc_mint, token::authority = market)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = market.usdc_mint, token::authority = funder)]
    pub funder_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct LpCtx<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = feed, has_one = vault)]
    pub market: Box<Account<'info, Market>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(init_if_needed, payer = owner, space = 8 + LpPosition::INIT_SPACE,
              seeds = [LP_SEED, market.key().as_ref(), owner.key().as_ref()], bump)]
    pub lp: Account<'info, LpPosition>,
    #[account(mut, token::mint = market.usdc_mint, token::authority = owner)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}
impl<'info> LpCtx<'info> {
    fn user_to_vault(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(self.token_program.key(), Transfer {
            from: self.user_usdc.to_account_info(),
            to: self.vault.to_account_info(),
            authority: self.owner.to_account_info(),
        })
    }
}

#[derive(Accounts)]
#[instruction(is_long: bool)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = feed, has_one = vault)]
    pub market: Box<Account<'info, Market>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = owner, space = 8 + Position::INIT_SPACE,
              seeds = [POS_SEED, market.key().as_ref(), owner.key().as_ref(), &[is_long as u8]], bump)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, token::mint = market.usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}
impl<'info> OpenPosition<'info> {
    fn trader_to_vault(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(self.token_program.key(), Transfer {
            from: self.owner_usdc.to_account_info(),
            to: self.vault.to_account_info(),
            authority: self.owner.to_account_info(),
        })
    }
}

#[derive(Accounts)]
#[instruction(salt: [u8; 32], is_long: bool)]
pub struct OpenPositionPrivate<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = feed, has_one = vault)]
    pub market: Box<Account<'info, Market>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = owner, space = 8 + Position::INIT_SPACE,
              seeds = [PRIV_POS_SEED, market.key().as_ref(), owner.key().as_ref(), &[is_long as u8]], bump)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, token::mint = market.usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}
impl<'info> OpenPositionPrivate<'info> {
    fn trader_to_vault(&self) -> CpiContext<'_, '_, '_, 'info, Transfer<'info>> {
        CpiContext::new(self.token_program.key(), Transfer {
            from: self.owner_usdc.to_account_info(),
            to: self.vault.to_account_info(),
            authority: self.owner.to_account_info(),
        })
    }
}

#[derive(Accounts)]
pub struct ClosePosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = feed, has_one = vault)]
    pub market: Box<Account<'info, Market>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, close = owner, has_one = owner, has_one = market, constraint = position.size > 0 @ PerpError::Empty)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, token::mint = market.usdc_mint)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ClosePositionPrivate<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = feed, has_one = vault)]
    pub market: Box<Account<'info, Market>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, close = owner, has_one = owner, has_one = market,
              constraint = position.is_private && position.size_bucket > 0 @ PerpError::Empty)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, token::mint = market.usdc_mint)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Crank<'info> {
    #[account(mut, has_one = feed)]
    pub market: Box<Account<'info, Market>>,
    pub feed: Box<Account<'info, Feed>>,
}

#[derive(Accounts)]
pub struct Liquidate<'info> {
    pub keeper: Signer<'info>,
    #[account(mut, has_one = feed, has_one = vault)]
    pub market: Box<Account<'info, Market>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, has_one = market, constraint = position.size > 0 @ PerpError::Empty)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, token::mint = market.usdc_mint)]
    pub keeper_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    // ---- added in v2: keepers must pass these ----
    #[account(mut, has_one = market, seeds = [INSURANCE_SEED, market.key().as_ref()], bump)]
    pub insurance: Box<Account<'info, InsuranceFund>>,
    #[account(mut, seeds = [INS_VAULT_SEED, market.key().as_ref()], bump,
              token::mint = market.usdc_mint, token::authority = market)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,
}

#[derive(Accounts)]
pub struct LiquidatePrivate<'info> {
    pub keeper: Signer<'info>,
    #[account(mut, has_one = feed, has_one = vault)]
    pub market: Box<Account<'info, Market>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, has_one = market, constraint = position.is_private && position.size_bucket > 0 @ PerpError::Empty)]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, token::mint = market.usdc_mint)]
    pub keeper_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    #[account(mut, has_one = market, seeds = [INSURANCE_SEED, market.key().as_ref()], bump)]
    pub insurance: Box<Account<'info, InsuranceFund>>,
    #[account(mut, seeds = [INS_VAULT_SEED, market.key().as_ref()], bump,
              token::mint = market.usdc_mint, token::authority = market)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,
}

#[derive(Accounts)]
pub struct SyncLeverageCap<'info> {
    /// Permissionless caller. Signs the tx only; no authority is needed.
    pub keeper: Signer<'info>,
    #[account(mut)]
    pub market: Box<Account<'info, Market>>,
    /// CHECK: blocks_shield's Opacity PDA. The handler verifies owner == SHIELD_PROGRAM_ID, the key is
    /// the PDA for ["opacity", market.feed], the discriminator matches, and the stored feed equals the market feed.
    pub opacity: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Reap<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, close = owner, has_one = owner,
              constraint = position.size == 0 && position.size_bucket == 0 @ PerpError::NotEmpty)]
    pub position: Box<Account<'info, Position>>,
}

// ---------------- events / errors ----------------

#[event]
pub struct PositionOpened { pub market: Pubkey, pub owner: Pubkey, pub is_long: bool, pub size: u64, pub entry: u64, pub collateral: u64, pub fee: u64 }
#[event]
pub struct PositionClosed { pub market: Pubkey, pub owner: Pubkey, pub mark: u64, pub pnl: i64, pub funding: i64, pub payout: u64 }
#[event]
pub struct FundingApplied { pub market: Pubkey, pub rate: i64, pub periods: u32, pub mark: u64, pub index: u64, pub yield_bps: u32 }
/// Fields appended in v2: maintenance used, insurance routing, bad debt, and the resulting fund balance.
#[event]
pub struct Liquidated {
    pub market: Pubkey, pub owner: Pubkey, pub closed: u64, pub full: bool, pub keeper_fee: u64,
    pub maint_bps: u64, pub insurance_cut: u64, pub shortfall: u64, pub covered: u64, pub bad_debt: u64, pub insurance_balance: u64,
}
#[event]
pub struct LeverageCapSynced { pub market: Pubkey, pub opacity_cap: u8, pub leverage_cap: u8 }
#[event]
pub struct InsuranceFunded { pub market: Pubkey, pub funder: Pubkey, pub amount: u64, pub balance: u64, pub bad_debt: u64 }
/// Private open: no size or entry, only the public side, collateral and fee.
#[event]
pub struct PrivatePositionOpened { pub market: Pubkey, pub owner: Pubkey, pub is_long: bool, pub collateral: u64, pub fee: u64 }
/// Private close: only the payout, so the trade's pnl and funding stay off the log.
#[event]
pub struct PrivatePositionClosed { pub market: Pubkey, pub owner: Pubkey, pub payout: u64 }
#[event]
pub struct PrivateLiquidated {
    pub market: Pubkey, pub owner: Pubkey, pub keeper_fee: u64, pub maint_bps: u64, pub insurance_cut: u64,
    pub shortfall: u64, pub covered: u64, pub bad_debt: u64, pub insurance_balance: u64,
}

#[error_code]
pub enum PerpError {
    #[msg("Bad market params")] BadParams,
    #[msg("Amount too small")] ZeroAmount,
    #[msg("Oracle feed is paused or stale")] FeedUnusable,
    #[msg("Leverage out of range")] Leverage,
    #[msg("This side is full — take the other side and earn the contrarian bonus")] SideCapReached,
    #[msg("Arithmetic overflow")] Overflow,
    #[msg("Funding period not elapsed")] TooEarly,
    #[msg("Position is healthy")] Healthy,
    #[msg("Position is empty")] Empty,
    #[msg("Position not empty")] NotEmpty,
    #[msg("LP funds are reserved for open interest")] LpLocked,
    #[msg("Vault insolvent")] VaultInsolvent,
    #[msg("Not enough LP capital for more open interest")] LpCapacity,
    #[msg("LP deposits are locked for 7 days")] LpCooldown,
    #[msg("Revealed size/entry/salt do not match the position commitment")] CommitMismatch,
    #[msg("Leverage above the tile's opacity cap")] LeverageCapExceeded,
    #[msg("Opacity account is not the blocks_shield PDA for this market's feed")] BadOpacity,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn commitment_binds_all_fields() {
        let owner = Pubkey::new_from_array([7u8; 32]);
        let salt = [1u8; 32];
        let c = commitment(5_000_000_000, 100_000_000, &salt, &owner);
        // deterministic
        assert_eq!(c, commitment(5_000_000_000, 100_000_000, &salt, &owner));
        // verification succeeds only for the exact (size, entry, salt, owner)
        assert_ne!(c, commitment(5_000_000_001, 100_000_000, &salt, &owner));
        assert_ne!(c, commitment(5_000_000_000, 100_000_001, &salt, &owner));
        assert_ne!(c, commitment(5_000_000_000, 100_000_000, &[2u8; 32], &owner));
        assert_ne!(c, commitment(5_000_000_000, 100_000_000, &salt, &Pubkey::new_from_array([8u8; 32])));
    }

    #[test]
    fn validate_params_rejects_bad_vol_band() {
        let mut p = MarketParams {
            kappa_bps: 10_000, iota_bps: 1, gamma_bps: 5, usdc_rate_bps: 400, skew_premium_bps: 50,
            max_leverage: 5, oi_cap_side: 1, funding_interval_secs: 3600,
            insurance_share_bps: DEFAULT_INSURANCE_SHARE_BPS, vol_base_bps: 1000, vol_k: 10,
            vol_min_bps: 500, vol_max_bps: 2500,
        };
        assert!(validate_params(&p).is_ok());
        p.vol_min_bps = 2000; // min > base
        assert!(validate_params(&p).is_err());
        p.vol_min_bps = 500;
        p.vol_max_bps = 6000; // IM would exceed 100%
        assert!(validate_params(&p).is_err());
        p.vol_max_bps = 2500;
        p.insurance_share_bps = 10_001;
        assert!(validate_params(&p).is_err());
    }

    fn feed_with(as_of: i64, max_age_secs: i64, paused: bool) -> Feed {
        Feed {
            id: [0; 16], council: Pubkey::default(), value: 100_000_000, yield_bps: 0, as_of, round: 1,
            source_sha: [0; 32], max_move_bps: 0, max_age_secs, paused, bump: 0, commits: 0, reveals: 0,
            history: [blocks_oracle::HistEntry::default(); blocks_oracle::HIST], method_hash: [0; 32], paused_at: 0,
        }
    }

    #[test]
    fn paused_feed_blocks_every_gated_action() {
        // The same predicate guards close_position, deposit_lp, withdraw_lp, liquidate and the
        // private variants. Exercised on a real Feed value, not a copy of the logic.
        let now = 1_000_000;
        assert!(!feed_usable(&feed_with(now, 3600, true), now));
        assert!(!feed_usable(&feed_with(now - 10, 3600, true), now));
        // paused overrides freshness and matches the oracle's own rule
        let f = feed_with(now, 3600, true);
        assert_eq!(feed_usable(&f, now), f.is_usable(now));
    }

    #[test]
    fn unpaused_fresh_feed_is_accepted() {
        let now = 1_000_000;
        let fresh = feed_with(now, 3600, false);
        assert!(feed_usable(&fresh, now));
        assert_eq!(feed_usable(&fresh, now), fresh.is_usable(now));
        // stale: older than max_age_secs
        let stale = feed_with(now - 3601, 3600, false);
        assert!(!feed_usable(&stale, now));
        assert_eq!(feed_usable(&stale, now), stale.is_usable(now));
    }

    #[test]
    fn opacity_leverage_cap_rejects_above_cap() {
        // Market param 10x, tile opacity cap 3x: 3x opens, 4x is rejected by the open rule
        // (`leverage <= enforced_leverage_cap(params.max_leverage, market.leverage_cap)`).
        let cap = enforced_leverage_cap(10, 3);
        assert!(3 <= cap);
        assert!(!(4 <= cap));
        // Opacity cap looser than the param: param still binds, cap never raised.
        assert_eq!(enforced_leverage_cap(5, 10), 5);
        // New market: leverage_cap = params.max_leverage, so the cap equals the param until synced.
        assert_eq!(enforced_leverage_cap(7, 7), 7);
    }

    #[test]
    fn shield_program_id_constant_matches_declared_id() {
        // Must equal blocks_shield's declare_id!; the string is copied from programs/blocks_shield/src/lib.rs.
        assert_eq!(SHIELD_PROGRAM_ID, "2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu".parse::<Pubkey>().unwrap());
    }

    #[test]
    fn discriminator_constant_matches_hash() {
        // Anchor: discriminator = sha256("account:<Name>")[..8].
        let h = hashv(&[b"account:Opacity"]).to_bytes();
        assert_eq!(OPACITY_DISC, h[..8]);
    }

    #[test]
    fn opacity_pda_depends_on_feed() {
        let a = Pubkey::new_from_array([1u8; 32]);
        let b = Pubkey::new_from_array([2u8; 32]);
        let (pa, _) = Pubkey::find_program_address(&[OPACITY_SEED, a.as_ref()], &SHIELD_PROGRAM_ID);
        let (pb, _) = Pubkey::find_program_address(&[OPACITY_SEED, b.as_ref()], &SHIELD_PROGRAM_ID);
        assert_ne!(pa, pb);
    }

    #[test]
    fn ring_appends_once_per_round() {
        let mut obs = [0u64; VOL_WINDOW];
        let (mut count, mut head, mut last) = (0u8, 0u8, 0u64);
        ring_push(&mut obs, &mut count, &mut head, &mut last, 100, 1);
        ring_push(&mut obs, &mut count, &mut head, &mut last, 100, 1); // same round: no-op
        assert_eq!((count, head), (1, 1));
        ring_push(&mut obs, &mut count, &mut head, &mut last, 110, 2);
        assert_eq!((count, head, obs[1]), (2, 2, 110));
        // wrap past the window: count saturates, head keeps moving
        for r in 3..=40u64 {
            ring_push(&mut obs, &mut count, &mut head, &mut last, 100 + r, r);
        }
        assert_eq!(count as usize, VOL_WINDOW);
        assert_eq!(head as usize, 40 % VOL_WINDOW);
        // the window is chronological after wrap: newest is 140, oldest surviving is 111
        let (w, n) = ordered_window(&obs, count as usize, head as usize);
        assert_eq!(n, VOL_WINDOW);
        assert_eq!(w[VOL_WINDOW - 1], 140);
        assert_eq!(w[0], 111);
    }
}

#[event]
pub struct RoyaltiesRouted { pub market: Pubkey, pub epoch: u32, pub amount: u64 }
