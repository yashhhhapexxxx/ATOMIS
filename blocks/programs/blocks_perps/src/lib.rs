//! blocks_perps: one perpetual market per property index tile.
//! - LP vault is the counterparty (Jupiter-JLP style), so there is always a price.
//! - Funding = Binance-style clamped premium  −  (rental yield − cash rate): longs earn rent.
//! - Side OI caps + fee waiver for the less crowded side ("contrarian bonus").
//! - Partial liquidations (25% steps), permissionless keepers.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use blocks_oracle::Feed;

pub mod math;
use math::*;

declare_id!("CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA");

pub const MARKET_SEED: &[u8] = b"market";
pub const VAULT_SEED: &[u8] = b"vault";
pub const LP_SEED: &[u8] = b"lp";
pub const POS_SEED: &[u8] = b"pos";
pub const PRICE_SCALE: u128 = 1_000_000;
pub const TAKER_FEE_BPS: u64 = 5; // 0.05%
/// After keeper downtime, charge at most this many missed funding periods (at today's skew) instead of
/// all of them: a day of downtime must not wipe positions out. 21 × 8h = one week.
pub const MAX_CATCHUP_PERIODS: i64 = 21;
pub const MAINT_MARGIN_BPS: u64 = 1_000; // 10%
pub const LIQ_STEP_BPS: u64 = 2_500; // 25% per liquidation call
pub const LIQ_FEE_BPS: u64 = 100; // 1% of the closed notional to the keeper
pub const LP_RESERVE_BPS: u64 = 2_000;
/// Max one-side open interest as a multiple of LP NAV.
pub const LP_OI_MULT: i128 = 2;
/// Parcl lesson: ~$74M left right after its airdrop. LP money is locked 7 days after each deposit,
/// so traders always face stable capital.
pub const LP_COOLDOWN_SECS: i64 = 7 * 86_400; // LPs keep ≥ 20% of max side OI in the vault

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
}

#[program]
pub mod blocks_perps {
    use super::*;

    pub fn init_market(ctx: Context<InitMarket>, params: MarketParams) -> Result<()> {
        require!(params.max_leverage >= 1 && params.max_leverage <= 10, PerpError::BadParams);
        require!(params.funding_interval_secs > 0, PerpError::BadParams);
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
        Ok(())
    }

    pub fn set_params(ctx: Context<AdminMarket>, params: MarketParams) -> Result<()> {
        require!(params.max_leverage >= 1 && params.max_leverage <= 10, PerpError::BadParams);
        ctx.accounts.market.params = params;
        Ok(())
    }

    // ---------------- LP ----------------

    pub fn deposit_lp(ctx: Context<LpCtx>, amount: u64) -> Result<()> {
        require!(amount > 0, PerpError::ZeroAmount);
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
        require!(feed.is_usable(now), PerpError::FeedUnusable);
        let m = &ctx.accounts.market;
        require!(leverage >= 1 && leverage <= m.params.max_leverage, PerpError::Leverage);
        require!(collateral >= 1_000_000, PerpError::ZeroAmount); // min $1

        let size = collateral.checked_mul(leverage as u64).ok_or(PerpError::Overflow)?;
        let (side_oi, other_oi) = if is_long { (m.oi_long, m.oi_short) } else { (m.oi_short, m.oi_long) };
        require!(side_oi + size <= m.params.oi_cap_side, PerpError::SideCapReached);
        // P2: open interest can never outgrow the LP capital that backs it.
        let nav = lp_nav(m, feed, ctx.accounts.vault.amount)?;
        require!((side_oi + size) as i128 <= nav.max(0) * LP_OI_MULT, PerpError::LpCapacity);

        // P1: contrarian bonus only if this side is STILL the smaller (or equal) side after the trade.
        let fee = if side_oi + size <= other_oi { 0 } else { size * TAKER_FEE_BPS / 10_000 };
        let entry = mark_price(feed.value, m.oi_long + if is_long { size } else { 0 },
                               m.oi_short + if is_long { 0 } else { size }, m.params.skew_premium_bps);

        token::transfer(ctx.accounts.trader_to_vault(), collateral)?;

        let m = &mut ctx.accounts.market;
        let units = size as u128 * PRICE_SCALE / entry.max(1) as u128;
        let cum = m.cum_funding;
        if is_long {
            m.oi_long += size;
            m.units_long += units;
            m.cumw_long += cum * size as i128;
        } else {
            m.oi_short += size;
            m.units_short += units;
            m.cumw_short += cum * size as i128;
        }
        let net_collateral = collateral - fee; // fee stays in the vault → LPs
        m.total_collateral += net_collateral;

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

    pub fn close_position(ctx: Context<ClosePosition>) -> Result<()> {
        let feed = &ctx.accounts.feed;
        let m = &ctx.accounts.market;
        let p = &ctx.accounts.position;
        let mark = mark_price(feed.value, m.oi_long, m.oi_short, m.params.skew_premium_bps);
        let pl = pnl(p.is_long, p.size, p.entry, mark);
        let owed = funding_owed(p.is_long, p.size, m.cum_funding, p.cum_entry);
        let fee = (p.size * TAKER_FEE_BPS / 10_000) as i128;
        let eq = equity(p.collateral, pl, owed) - fee;
        let payout = if eq > 0 { (eq as u64).min(ctx.accounts.vault.amount) } else { 0 };

        let (size, units, cum_entry, coll, is_long) = (p.size, p.size as u128 * PRICE_SCALE / p.entry.max(1) as u128, p.cum_entry, p.collateral, p.is_long);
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
        require!(feed.is_usable(Clock::get()?.unix_timestamp), PerpError::FeedUnusable);
        let m = &ctx.accounts.market;
        let p = &ctx.accounts.position;
        let mark = mark_price(feed.value, m.oi_long, m.oi_short, m.params.skew_premium_bps);
        let pl = pnl(p.is_long, p.size, p.entry, mark);
        let owed = funding_owed(p.is_long, p.size, m.cum_funding, p.cum_entry);
        let eq = equity(p.collateral, pl, owed);
        let maint = (p.size * MAINT_MARGIN_BPS / 10_000) as i128;
        require!(eq < maint, PerpError::Healthy);

        let step = (p.size * LIQ_STEP_BPS / 10_000).max(1);
        let full = eq <= 0 || step >= p.size || p.size - step < 1_000_000;
        let closed = if full { p.size } else { step };
        let keeper_fee = (closed * LIQ_FEE_BPS / 10_000).min(eq.max(0) as u64);

        let is_long = p.is_long;
        let units_closed = closed as u128 * PRICE_SCALE / p.entry.max(1) as u128;
        let (old_size, old_coll, old_cum) = (p.size, p.collateral, p.cum_entry);
        // Realise all funding + the closed share of PnL into collateral.
        let realised = p.collateral as i128 - owed + pl * closed as i128 / p.size as i128 - keeper_fee as i128;

        let m = &mut ctx.accounts.market;
        // remove whole position from aggregates, then re-add the remainder
        remove_from_market(m, is_long, old_size, old_size as u128 * PRICE_SCALE / ctx.accounts.position.entry.max(1) as u128, old_cum, old_coll);
        if !full && realised > 0 {
            let rem = old_size - closed;
            let units_rem = (old_size as u128 * PRICE_SCALE / ctx.accounts.position.entry.max(1) as u128) - units_closed;
            let cum = m.cum_funding;
            if is_long { m.oi_long += rem; m.units_long += units_rem; m.cumw_long += cum * rem as i128; }
            else { m.oi_short += rem; m.units_short += units_rem; m.cumw_short += cum * rem as i128; }
            m.total_collateral += realised as u64;
            let p = &mut ctx.accounts.position;
            p.size = rem;
            p.collateral = realised as u64;
            p.cum_entry = cum;
        } else {
            // Fully liquidated: whatever is left goes to LPs (bad debt is absorbed by LPs).
            let p = &mut ctx.accounts.position;
            p.size = 0;
            p.collateral = 0;
        }
        if keeper_fee > 0 {
            transfer_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.keeper_usdc,
                                &ctx.accounts.token_program, keeper_fee)?;
        }
        emit!(Liquidated { market: ctx.accounts.market.key(), owner: ctx.accounts.position.owner, closed, full, keeper_fee });
        Ok(())
    }

    /// Owner reclaims the rent of a fully liquidated (size 0) position account.
    pub fn reap_position(_ctx: Context<Reap>) -> Result<()> {
        Ok(())
    }
}

// ---------------- helpers ----------------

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
pub fn lp_nav(m: &Market, feed: &Feed, vault_amount: u64) -> Result<i128> {
    let mark = mark_price(feed.value, m.oi_long, m.oi_short, m.params.skew_premium_bps) as i128;
    let long_pnl = m.units_long as i128 * mark / PRICE_SCALE as i128 - m.oi_long as i128;
    let short_pnl = m.oi_short as i128 - m.units_short as i128 * mark / PRICE_SCALE as i128;
    let long_owed = (m.cum_funding * m.oi_long as i128 - m.cumw_long) / RATE;
    let short_owed = -((m.cum_funding * m.oi_short as i128 - m.cumw_short) / RATE);
    let traders_claim = long_pnl + short_pnl - long_owed - short_owed;
    Ok(vault_amount as i128 - m.total_collateral as i128 - traders_claim)
}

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
}
impl Market {
    pub const SPACE: usize = 8 + 32 * 4 + (2 + 4 + 2 + 4 + 2 + 1 + 8 + 8) + 8 + 16 + 8 + 8 + 8 + 16 + 16 + 16 + 16 + 8 + 16 + 1 + 64;
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub is_long: bool,
    pub size: u64,
    pub entry: u64,
    pub collateral: u64,
    pub cum_entry: i128,
    pub opened_at: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct LpPosition {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub shares: u128,
    pub last_deposit_ts: i64,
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
}

#[derive(Accounts)]
pub struct Reap<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, close = owner, has_one = owner, constraint = position.size == 0 @ PerpError::NotEmpty)]
    pub position: Box<Account<'info, Position>>,
}

// ---------------- events / errors ----------------

#[event]
pub struct PositionOpened { pub market: Pubkey, pub owner: Pubkey, pub is_long: bool, pub size: u64, pub entry: u64, pub collateral: u64, pub fee: u64 }
#[event]
pub struct PositionClosed { pub market: Pubkey, pub owner: Pubkey, pub mark: u64, pub pnl: i64, pub funding: i64, pub payout: u64 }
#[event]
pub struct FundingApplied { pub market: Pubkey, pub rate: i64, pub periods: u32, pub mark: u64, pub index: u64, pub yield_bps: u32 }
#[event]
pub struct Liquidated { pub market: Pubkey, pub owner: Pubkey, pub closed: u64, pub full: bool, pub keeper_fee: u64 }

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
}
