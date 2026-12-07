//! blocks_shield: Owner Shield + owner data.
//!
//! 1. An owner commits to their property value: commitment = sha256(value ‖ salt), plus a public
//!    range [lo, hi] (paper 07 pattern: prove a range, never reveal the value).
//! 2. TRUST NOTE (shown in the app's trust table): in this version the range proof is checked
//!    off-chain by a prover service (zk range proof / zkTLS page proof) that co-signs as `attestor`.
//!    Replacing the attestor with an on-chain Groth16 verifier is the planned next step; the
//!    account layout already stores everything that verifier needs.
//! 3. open_shield: one click → a short on the city perp sized to midpoint(lo, hi) × hedge ratio,
//!    opened via CPI into blocks_perps (so the hedge is a normal, liquidatable perp position).
//! 4. submit_data: proven owners add rent / value data points for a tile; FeedStats counts them,
//!    which drives the tile's "opacity score" in the UI and future data royalties. Each accepted
//!    submission also increments `Opacity::proven_submissions` and refreshes the tile's score.
//! 5. Opacity (per feed, PDA ["opacity", feed]): derived score, leverage cap and spread.
//! 6. Data royalties (IDEA §3): RoyaltyPool per feed (USDC vault, PDA ["royalty_vault", feed]).
//!    Anyone funds it (fund_royalties). Each accepted submit_data counts toward the owner's
//!    Contributor and the epoch's EpochTotals. Epochs are 30 days. After an epoch closes, an
//!    owner claims floor(epoch funded × own count / epoch total) once (claim_royalties).
//!    Routing perps fees into the pool is NOT implemented here (needs a perps-side transfer/CPI).
//!
//! OPACITY RULE (integer math, all bps):
//!   score_bps = max(floor_bps, base_bps − min(proven_submissions, cap) × step_bps)
//!   Defaults: base 10000, step 150, cap 40, floor 2000. A fresh tile is fully opaque (10000);
//!   each proven submission lowers it by 150 until the cap. NOTE: with these defaults the
//!   minimum reachable score is 10000 − 40 × 150 = 4000, so the floor (2000) only binds if
//!   the parameters are changed (e.g. step 200 or cap 80 at step 150).
//!   Leverage tiers: score ≤ 4000 → 5x, ≤ 7000 → 3x, otherwise 2x.
//!   Spread (advisory): spread_bps = score_bps / 100, i.e. 0–100 bps.
//!   The leverage cap is STORED, not enforced: blocks_perps `set_params` requires the market
//!   admin signature, which shield cannot provide (see report / `apply_opacity` docs).
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount};
use blocks_oracle::Feed;
use blocks_perps::program::BlocksPerps;
use blocks_perps::Market;

declare_id!("2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu");

pub const SHIELD_CONFIG_SEED: &[u8] = b"shield_config";
pub const PROOF_SEED: &[u8] = b"owner_proof";
pub const STATS_SEED: &[u8] = b"feed_stats";
pub const DATA_SEED: &[u8] = b"data";
pub const OPACITY_SEED: &[u8] = b"opacity";
pub const ROYALTY_POOL_SEED: &[u8] = b"royalty_pool";
pub const ROYALTY_VAULT_SEED: &[u8] = b"royalty_vault";
pub const CONTRIBUTOR_SEED: &[u8] = b"contributor";
pub const EPOCH_TOTALS_SEED: &[u8] = b"epoch_totals";

/// Royalty epoch length: 30 days. Epoch n covers [n × EPOCH_SECONDS, (n+1) × EPOCH_SECONDS).
pub const EPOCH_SECONDS: i64 = 30 * 24 * 60 * 60;

/// Epoch index for a unix timestamp. Timestamps before 1970 are clamped to epoch 0.
pub fn epoch_of(ts: i64) -> std::result::Result<u32, ShieldError> {
    let secs = ts.max(0);
    u32::try_from(secs / EPOCH_SECONDS).map_err(|_| ShieldError::Overflow)
}

/// Pure royalty share: floor(funded × count / total), computed in u128.
/// Because count ≤ total, the result is ≤ funded, and since the per-contributor counts of an
/// epoch sum to `total`, the shares of all contributors sum to ≤ funded (dust stays in the vault).
pub fn royalty_share(funded: u64, count: u32, total: u32) -> std::result::Result<u64, ShieldError> {
    if total == 0 || count > total {
        return Err(ShieldError::InvalidTotals);
    }
    let share = (funded as u128) * (count as u128) / (total as u128);
    u64::try_from(share).map_err(|_| ShieldError::Overflow)
}

/// All checks for claiming one epoch, returning the payout. Pure so it can be unit-tested.
/// - the epoch must be closed (claim_epoch < now_epoch)
/// - the contributor must not have claimed it yet
/// - the contributor must have a count, and the share must be non-zero
pub fn check_claim(
    now_epoch: u32,
    claim_epoch: u32,
    claimed: bool,
    count: u32,
    total: u32,
    funded: u64,
) -> std::result::Result<u64, ShieldError> {
    if claim_epoch >= now_epoch {
        return Err(ShieldError::EpochNotClosed);
    }
    if claimed {
        return Err(ShieldError::AlreadyClaimed);
    }
    if count == 0 {
        return Err(ShieldError::NothingToClaim);
    }
    let share = royalty_share(funded, count, total)?;
    if share == 0 {
        return Err(ShieldError::NothingToClaim);
    }
    Ok(share)
}

/// Opacity parameters. Single source of truth for the score rule, see module docs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OpacityParams {
    /// Score of a tile with zero proven submissions.
    pub base_bps: u32,
    /// Score reduction per proven submission.
    pub step_bps: u32,
    /// Submissions beyond this count do not lower the score further.
    pub cap: u32,
    /// Lowest possible score.
    pub floor_bps: u32,
}

pub const OPACITY_PARAMS: OpacityParams = OpacityParams {
    base_bps: 10_000,
    step_bps: 150,
    cap: 40,
    floor_bps: 2_000,
};

/// Leverage tiers: score ≤ TIER1_MAX_SCORE → TIER1_LEVERAGE, score ≤ TIER2_MAX_SCORE → TIER2_LEVERAGE,
/// otherwise DEFAULT_LEVERAGE.
pub const LEVERAGE_TIER1_MAX_SCORE: u32 = 4_000;
pub const LEVERAGE_TIER1: u8 = 5;
pub const LEVERAGE_TIER2_MAX_SCORE: u32 = 7_000;
pub const LEVERAGE_TIER2: u8 = 3;
pub const LEVERAGE_DEFAULT: u8 = 2;

/// Spread divisor: spread_bps = score_bps / SPREAD_DIVISOR (advisory until a program enforces it).
pub const SPREAD_DIVISOR: u32 = 100;

/// Pure opacity score (bps) for `proven` accepted submissions, using the given parameters.
/// Returns `ShieldError::Overflow` if the intermediate reduction does not fit in u32.
pub fn opacity_score_with(p: &OpacityParams, proven: u32) -> Result<u32> {
    let counted = proven.min(p.cap);
    let reduction = counted.checked_mul(p.step_bps).ok_or_else(|| error!(ShieldError::Overflow))?;
    let raw = p.base_bps.saturating_sub(reduction);
    Ok(raw.max(p.floor_bps).min(p.base_bps))
}

/// Opacity score (bps) with the default parameters.
pub fn opacity_score_bps(proven: u32) -> Result<u32> {
    opacity_score_with(&OPACITY_PARAMS, proven)
}

/// Maximum leverage allowed on a tile with the given score (tiers in the module docs).
pub fn leverage_cap(score_bps: u32) -> u8 {
    if score_bps <= LEVERAGE_TIER1_MAX_SCORE {
        LEVERAGE_TIER1
    } else if score_bps <= LEVERAGE_TIER2_MAX_SCORE {
        LEVERAGE_TIER2
    } else {
        LEVERAGE_DEFAULT
    }
}

/// Advisory spread in bps derived from the score: score / 100 (0–100 bps).
pub fn spread_bps(score_bps: u32) -> u16 {
    (score_bps / SPREAD_DIVISOR) as u16
}

#[program]
pub mod blocks_shield {
    use super::*;

    pub fn init_config(ctx: Context<InitConfig>, attestor: Pubkey) -> Result<()> {
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.attestor = attestor;
        c.bump = ctx.bumps.config;
        Ok(())
    }

    /// Owner + attestor sign. Stores only the commitment and the public range.
    pub fn register_owner_proof(ctx: Context<RegisterProof>, commitment: [u8; 32], lo: u64, hi: u64, kind: u8) -> Result<()> {
        require_keys_eq!(ctx.accounts.attestor.key(), ctx.accounts.config.attestor, ShieldError::Unauthorized);
        require!(lo > 0 && hi >= lo && hi <= lo.saturating_mul(2), ShieldError::BadRange); // range at most 2× wide
        let p = &mut ctx.accounts.proof;
        p.owner = ctx.accounts.owner.key();
        p.feed = ctx.accounts.feed.key();
        p.commitment = commitment;
        p.lo = lo;
        p.hi = hi;
        p.kind = kind;
        p.attestor = ctx.accounts.attestor.key();
        p.created_at = Clock::get()?.unix_timestamp;
        let s = &mut ctx.accounts.stats;
        s.feed = ctx.accounts.feed.key();
        s.proven_owners += 1;
        emit!(OwnerProven { owner: p.owner, feed: p.feed, lo, hi });
        Ok(())
    }

    /// One-click hedge: short the city perp, notional = midpoint × hedge_ratio, at `leverage`.
    pub fn open_shield(ctx: Context<OpenShield>, hedge_ratio_bps: u16, leverage: u8) -> Result<()> {
        require!(hedge_ratio_bps > 0 && hedge_ratio_bps <= 10_000, ShieldError::BadRange);
        let p = &ctx.accounts.proof;
        let mid = (p.lo as u128 + p.hi as u128) / 2;
        let notional = (mid * hedge_ratio_bps as u128 / 10_000) as u64;
        let collateral = notional / leverage.max(1) as u64;
        blocks_perps::cpi::open_position(
            CpiContext::new(ctx.accounts.perps_program.key(), blocks_perps::cpi::accounts::OpenPosition {
                owner: ctx.accounts.owner.to_account_info(),
                market: ctx.accounts.market.to_account_info(),
                feed: ctx.accounts.feed.to_account_info(),
                vault: ctx.accounts.vault.to_account_info(),
                position: ctx.accounts.position.to_account_info(),
                owner_usdc: ctx.accounts.owner_usdc.to_account_info(),
                token_program: ctx.accounts.token_program.to_account_info(),
                system_program: ctx.accounts.system_program.to_account_info(),
            }),
            false,
            collateral,
            leverage,
        )?;
        ctx.accounts.proof.shield_notional = notional;
        ctx.accounts.stats.shields_opened += 1;
        emit!(ShieldOpened { owner: ctx.accounts.owner.key(), feed: ctx.accounts.feed.key(), notional, collateral, leverage });
        Ok(())
    }

    /// A proven owner adds one attested data point (e.g. monthly rent) for this tile.
    /// Also counts it as a proven submission on the tile's Opacity account (created on first use).
    /// `epoch` must be the current royalty epoch (see `epoch_of`); it selects the Contributor and
    /// EpochTotals accounts that this submission counts toward.
    pub fn submit_data(ctx: Context<SubmitData>, period: u32, value_commitment: [u8; 32], epoch: u32) -> Result<()> {
        require_keys_eq!(ctx.accounts.attestor.key(), ctx.accounts.config.attestor, ShieldError::Unauthorized);
        let now = Clock::get()?.unix_timestamp;
        require_eq!(epoch, epoch_of(now)?, ShieldError::WrongEpoch);

        let d = &mut ctx.accounts.data;
        d.owner = ctx.accounts.owner.key();
        d.feed = ctx.accounts.proof.feed;
        d.period = period;
        d.value_commitment = value_commitment;
        let s = &mut ctx.accounts.stats;
        s.data_points += 1;
        ctx.accounts.proof.data_points += 1;

        // Royalty accounting: per-owner and per-epoch counters move together so that the
        // contributor counts of an epoch always sum to its total.
        let c = &mut ctx.accounts.contributor;
        c.feed = ctx.accounts.proof.feed;
        c.owner = ctx.accounts.owner.key();
        c.epoch = epoch;
        c.bump = ctx.bumps.contributor;
        c.count = c.count.checked_add(1).ok_or(ShieldError::Overflow)?;
        let t = &mut ctx.accounts.epoch_totals;
        t.feed = ctx.accounts.proof.feed;
        t.epoch = epoch;
        t.bump = ctx.bumps.epoch_totals;
        t.total_submissions = t.total_submissions.checked_add(1).ok_or(ShieldError::Overflow)?;

        let o = &mut ctx.accounts.opacity;
        o.feed = ctx.accounts.proof.feed;
        o.bump = ctx.bumps.opacity;
        o.proven_submissions = o.proven_submissions.checked_add(1).ok_or(ShieldError::Overflow)?;
        o.refresh(now)?;
        emit_opacity(o);
        Ok(())
    }

    /// Permissionless: creates the royalty pool for a feed and its USDC vault. The USDC mint is
    /// taken from the feed's perps Market, so the pool can only hold the market's collateral mint.
    pub fn init_royalty_pool(ctx: Context<InitRoyaltyPool>) -> Result<()> {
        let p = &mut ctx.accounts.pool;
        p.feed = ctx.accounts.feed.key();
        p.usdc_mint = ctx.accounts.usdc_mint.key();
        p.total_funded = 0;
        p.total_claimed = 0;
        p.epoch = epoch_of(Clock::get()?.unix_timestamp)?;
        p.bump = ctx.bumps.pool;
        Ok(())
    }

    /// Permissionless: any signer adds USDC to a feed's royalty vault. Funds go into the
    /// current epoch's bucket (`epoch` must be the current epoch), so they are only claimable
    /// once that epoch has closed. Routing perps fees here is a later integration (not done).
    pub fn fund_royalties(ctx: Context<FundRoyalties>, epoch: u32, amount: u64) -> Result<()> {
        require!(amount > 0, ShieldError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        require_eq!(epoch, epoch_of(now)?, ShieldError::WrongEpoch);

        token::transfer(
            CpiContext::new(ctx.accounts.token_program.key(), token::Transfer {
                from: ctx.accounts.funder_usdc.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.funder.to_account_info(),
            }),
            amount,
        )?;

        let pool = &mut ctx.accounts.pool;
        pool.total_funded = pool.total_funded.checked_add(amount).ok_or(ShieldError::Overflow)?;
        pool.epoch = epoch;
        let t = &mut ctx.accounts.epoch_totals;
        t.feed = pool.feed;
        t.epoch = epoch;
        t.bump = ctx.bumps.epoch_totals;
        t.funded = t.funded.checked_add(amount).ok_or(ShieldError::Overflow)?;
        emit!(RoyaltyFunded {
            feed: pool.feed,
            funder: ctx.accounts.funder.key(),
            epoch,
            amount,
            total_funded: pool.total_funded,
        });
        Ok(())
    }

    /// Permissionless to call, but the owner must sign. Pays the owner's share of a closed epoch:
    /// floor(epoch funded × owner count / epoch total submissions). Once per owner per epoch.
    pub fn claim_royalties(ctx: Context<ClaimRoyalties>, epoch: u32) -> Result<()> {
        let now = epoch_of(Clock::get()?.unix_timestamp)?;
        let c = &mut ctx.accounts.contributor;
        let t = &ctx.accounts.epoch_totals;
        let share = check_claim(now, epoch, c.claimed, c.count, t.total_submissions, t.funded)?;
        c.claimed = true;

        let pool = &mut ctx.accounts.pool;
        pool.total_claimed = pool.total_claimed.checked_add(share).ok_or(ShieldError::Overflow)?;
        pool.epoch = now;
        let feed_key = pool.feed;
        let bump = pool.bump;

        let signer_seeds: &[&[&[u8]]] = &[&[ROYALTY_POOL_SEED, feed_key.as_ref(), &[bump]]];
        token::transfer(
            CpiContext::new_with_signer(ctx.accounts.token_program.key(), token::Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.owner_usdc.to_account_info(),
                authority: ctx.accounts.pool.to_account_info(),
            }, signer_seeds),
            share,
        )?;

        emit!(RoyaltyClaimed { feed: feed_key, owner: ctx.accounts.owner.key(), epoch, amount: share });
        Ok(())
    }

    /// Permissionless: creates the Opacity account for a feed at the fully opaque default
    /// (0 proven submissions, score 10000). Fails if it already exists.
    pub fn init_opacity(ctx: Context<InitOpacity>) -> Result<()> {
        let o = &mut ctx.accounts.opacity;
        o.feed = ctx.accounts.feed.key();
        o.proven_submissions = 0;
        o.bump = ctx.bumps.opacity;
        o.refresh(Clock::get()?.unix_timestamp)?;
        emit_opacity(o);
        Ok(())
    }

    /// Permissionless: re-derives score, leverage cap and spread for a feed and emits OpacityUpdated.
    ///
    /// The leverage cap is only STORED on the Opacity account. Enforcing it in blocks_perps would
    /// need either (a) `set_params` to accept a CPI signer that shield can control (e.g. make the
    /// market admin a shield PDA, or add an `apply_leverage_cap` ix that takes a signed
    /// `Opacity` account and writes `max_leverage`), or (b) a `max_leverage` check in
    /// `open_position` that reads the Opacity PDA. Neither is done here (perps is out of scope).
    pub fn apply_opacity(ctx: Context<ApplyOpacity>) -> Result<()> {
        let o = &mut ctx.accounts.opacity;
        require_keys_eq!(o.feed, ctx.accounts.feed.key(), ShieldError::InvalidFeed);
        o.refresh(Clock::get()?.unix_timestamp)?;
        emit_opacity(o);
        Ok(())
    }
}

fn emit_opacity(o: &Opacity) {
    emit!(OpacityUpdated {
        feed: o.feed,
        proven_submissions: o.proven_submissions,
        score_bps: o.score_bps,
        leverage_cap: o.leverage_cap,
        spread_bps: o.spread_bps,
    });
}

#[account]
#[derive(InitSpace)]
pub struct ShieldConfig {
    pub admin: Pubkey,
    pub attestor: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct OwnerProof {
    pub owner: Pubkey,
    pub feed: Pubkey,
    /// sha256(value ‖ salt); the value itself is never on chain
    pub commitment: [u8; 32],
    pub lo: u64,
    pub hi: u64,
    /// 0 = home value, 1 = rent, 2 = restaurant revenue, 3 = short-stay revenue
    pub kind: u8,
    pub attestor: Pubkey,
    pub created_at: i64,
    pub shield_notional: u64,
    pub data_points: u32,
}

/// Per-tile counters → "opacity score" in the UI (more proven data = clearer tile).
#[account]
#[derive(InitSpace)]
pub struct FeedStats {
    pub feed: Pubkey,
    pub proven_owners: u32,
    pub data_points: u32,
    pub shields_opened: u32,
}

/// Per-tile opacity state, PDA ["opacity", feed]. Score rule: see module docs.
#[account]
#[derive(InitSpace)]
pub struct Opacity {
    pub feed: Pubkey,
    /// Accepted owner submissions for this tile (incremented by submit_data).
    pub proven_submissions: u32,
    /// 0–10000, higher = more opaque (worse).
    pub score_bps: u16,
    /// Max leverage allowed on this tile (stored; not yet enforced on-chain).
    pub leverage_cap: u8,
    /// Advisory spread, score_bps / 100 (0–100 bps).
    pub spread_bps: u16,
    pub last_update_ts: i64,
    pub bump: u8,
}

impl Opacity {
    /// Re-derives score, leverage cap and spread from `proven_submissions`.
    pub fn refresh(&mut self, now: i64) -> Result<()> {
        let score = opacity_score_bps(self.proven_submissions)?;
        self.score_bps = score as u16;
        self.leverage_cap = leverage_cap(score);
        self.spread_bps = spread_bps(score);
        self.last_update_ts = now;
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct DataPoint {
    pub owner: Pubkey,
    pub feed: Pubkey,
    pub period: u32,
    pub value_commitment: [u8; 32],
}

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + ShieldConfig::INIT_SPACE, seeds = [SHIELD_CONFIG_SEED], bump)]
    pub config: Account<'info, ShieldConfig>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RegisterProof<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub attestor: Signer<'info>,
    #[account(seeds = [SHIELD_CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ShieldConfig>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(init, payer = owner, space = 8 + OwnerProof::INIT_SPACE,
              seeds = [PROOF_SEED, owner.key().as_ref(), feed.key().as_ref()], bump)]
    pub proof: Box<Account<'info, OwnerProof>>,
    #[account(init_if_needed, payer = owner, space = 8 + FeedStats::INIT_SPACE,
              seeds = [STATS_SEED, feed.key().as_ref()], bump)]
    pub stats: Account<'info, FeedStats>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OpenShield<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner, has_one = feed,
              seeds = [PROOF_SEED, owner.key().as_ref(), feed.key().as_ref()], bump)]
    pub proof: Box<Account<'info, OwnerProof>>,
    #[account(mut, seeds = [STATS_SEED, feed.key().as_ref()], bump)]
    pub stats: Account<'info, FeedStats>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut, has_one = feed)]
    pub market: Box<Account<'info, Market>>,
    /// CHECK: validated by blocks_perps (has_one = vault)
    #[account(mut)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: initialised by blocks_perps as the owner's short position PDA
    #[account(mut)]
    pub position: UncheckedAccount<'info>,
    #[account(mut)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub perps_program: Program<'info, BlocksPerps>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// Per-feed royalty pool, PDA ["royalty_pool", feed]. Its vault is PDA ["royalty_vault", feed].
#[account]
#[derive(InitSpace)]
pub struct RoyaltyPool {
    pub feed: Pubkey,
    /// USDC mint of the feed's perps market (vault mint).
    pub usdc_mint: Pubkey,
    pub total_funded: u64,
    pub total_claimed: u64,
    /// Last epoch the pool was funded or claimed in.
    pub epoch: u32,
    pub bump: u8,
}

/// One owner's submissions for one feed in one epoch, PDA ["contributor", feed, owner, epoch_le].
#[account]
#[derive(InitSpace)]
pub struct Contributor {
    pub feed: Pubkey,
    pub owner: Pubkey,
    pub epoch: u32,
    /// Accepted submissions by this owner in this epoch.
    pub count: u32,
    /// Set once the owner has claimed this epoch's royalties.
    pub claimed: bool,
    pub bump: u8,
}

/// Per-feed, per-epoch totals, PDA ["epoch_totals", feed, epoch_le].
#[account]
#[derive(InitSpace)]
pub struct EpochTotals {
    pub feed: Pubkey,
    pub epoch: u32,
    /// Sum of all Contributor counts for this epoch.
    pub total_submissions: u32,
    /// USDC funded during this epoch (fixed once the epoch closes).
    pub funded: u64,
    pub bump: u8,
}

#[derive(Accounts)]
#[instruction(period: u32, value_commitment: [u8; 32], epoch: u32)]
pub struct SubmitData<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub attestor: Signer<'info>,
    #[account(seeds = [SHIELD_CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, ShieldConfig>,
    #[account(mut, has_one = owner)]
    pub proof: Box<Account<'info, OwnerProof>>,
    #[account(mut, seeds = [STATS_SEED, proof.feed.as_ref()], bump)]
    pub stats: Account<'info, FeedStats>,
    #[account(init, payer = owner, space = 8 + DataPoint::INIT_SPACE,
              seeds = [DATA_SEED, proof.key().as_ref(), &period.to_le_bytes()], bump)]
    pub data: Account<'info, DataPoint>,
    #[account(init_if_needed, payer = owner, space = 8 + Contributor::INIT_SPACE,
              seeds = [CONTRIBUTOR_SEED, proof.feed.as_ref(), owner.key().as_ref(), &epoch.to_le_bytes()], bump)]
    pub contributor: Account<'info, Contributor>,
    #[account(init_if_needed, payer = owner, space = 8 + EpochTotals::INIT_SPACE,
              seeds = [EPOCH_TOTALS_SEED, proof.feed.as_ref(), &epoch.to_le_bytes()], bump)]
    pub epoch_totals: Account<'info, EpochTotals>,
    #[account(init_if_needed, payer = owner, space = 8 + Opacity::INIT_SPACE,
              seeds = [OPACITY_SEED, proof.feed.as_ref()], bump)]
    pub opacity: Account<'info, Opacity>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitRoyaltyPool<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub feed: Box<Account<'info, Feed>>,
    /// The feed's perps market; supplies the USDC mint for the vault.
    #[account(has_one = feed)]
    pub market: Box<Account<'info, Market>>,
    #[account(address = market.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(init, payer = payer, space = 8 + RoyaltyPool::INIT_SPACE,
              seeds = [ROYALTY_POOL_SEED, feed.key().as_ref()], bump)]
    pub pool: Box<Account<'info, RoyaltyPool>>,
    #[account(init, payer = payer, seeds = [ROYALTY_VAULT_SEED, feed.key().as_ref()], bump,
              token::mint = usdc_mint, token::authority = pool)]
    pub vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(epoch: u32, amount: u64)]
pub struct FundRoyalties<'info> {
    #[account(mut)]
    pub funder: Signer<'info>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut, seeds = [ROYALTY_POOL_SEED, feed.key().as_ref()], bump = pool.bump)]
    pub pool: Box<Account<'info, RoyaltyPool>>,
    #[account(mut, seeds = [ROYALTY_VAULT_SEED, feed.key().as_ref()], bump,
              token::mint = pool.usdc_mint, token::authority = pool)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = pool.usdc_mint, token::authority = funder)]
    pub funder_usdc: Box<Account<'info, TokenAccount>>,
    #[account(init_if_needed, payer = funder, space = 8 + EpochTotals::INIT_SPACE,
              seeds = [EPOCH_TOTALS_SEED, feed.key().as_ref(), &epoch.to_le_bytes()], bump)]
    pub epoch_totals: Box<Account<'info, EpochTotals>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(epoch: u32)]
pub struct ClaimRoyalties<'info> {
    pub owner: Signer<'info>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut, seeds = [ROYALTY_POOL_SEED, feed.key().as_ref()], bump = pool.bump)]
    pub pool: Box<Account<'info, RoyaltyPool>>,
    #[account(mut, seeds = [ROYALTY_VAULT_SEED, feed.key().as_ref()], bump,
              token::mint = pool.usdc_mint, token::authority = pool)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, has_one = owner, has_one = feed,
              seeds = [CONTRIBUTOR_SEED, feed.key().as_ref(), owner.key().as_ref(), &epoch.to_le_bytes()],
              bump = contributor.bump)]
    pub contributor: Box<Account<'info, Contributor>>,
    #[account(seeds = [EPOCH_TOTALS_SEED, feed.key().as_ref(), &epoch.to_le_bytes()], bump = epoch_totals.bump)]
    pub epoch_totals: Box<Account<'info, EpochTotals>>,
    #[account(mut, token::mint = pool.usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct InitOpacity<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(init, payer = payer, space = 8 + Opacity::INIT_SPACE,
              seeds = [OPACITY_SEED, feed.key().as_ref()], bump)]
    pub opacity: Account<'info, Opacity>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ApplyOpacity<'info> {
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut, seeds = [OPACITY_SEED, feed.key().as_ref()], bump = opacity.bump)]
    pub opacity: Account<'info, Opacity>,
}

#[event]
pub struct OwnerProven { pub owner: Pubkey, pub feed: Pubkey, pub lo: u64, pub hi: u64 }
#[event]
pub struct ShieldOpened { pub owner: Pubkey, pub feed: Pubkey, pub notional: u64, pub collateral: u64, pub leverage: u8 }
#[event]
pub struct OpacityUpdated {
    pub feed: Pubkey,
    pub proven_submissions: u32,
    pub score_bps: u16,
    pub leverage_cap: u8,
    pub spread_bps: u16,
}

#[event]
pub struct RoyaltyFunded { pub feed: Pubkey, pub funder: Pubkey, pub epoch: u32, pub amount: u64, pub total_funded: u64 }
#[event]
pub struct RoyaltyClaimed { pub feed: Pubkey, pub owner: Pubkey, pub epoch: u32, pub amount: u64 }

#[error_code]
pub enum ShieldError {
    #[msg("Unauthorized attestor")] Unauthorized,
    #[msg("Bad range or ratio")] BadRange,
    #[msg("Opacity account does not belong to this feed")] InvalidFeed,
    #[msg("Arithmetic overflow")] Overflow,
    #[msg("Epoch argument is not the current epoch")] WrongEpoch,
    #[msg("Epoch is not closed yet")] EpochNotClosed,
    #[msg("Royalties for this epoch were already claimed")] AlreadyClaimed,
    #[msg("Nothing to claim")] NothingToClaim,
    #[msg("Amount must be greater than zero")] ZeroAmount,
    #[msg("Epoch totals are inconsistent")] InvalidTotals,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zero_proofs_is_fully_opaque() {
        assert_eq!(opacity_score_bps(0).unwrap(), 10_000);
    }

    #[test]
    fn cap_reached_gives_capped_score() {
        // 10000 − 40 × 150 = 4000 with default params (floor 2000 not reached).
        assert_eq!(opacity_score_bps(40).unwrap(), 4_000);
        // Submissions past the cap do not lower it further.
        assert_eq!(opacity_score_bps(41).unwrap(), 4_000);
        assert_eq!(opacity_score_bps(u32::MAX).unwrap(), 4_000);
    }

    #[test]
    fn floor_binds_when_reduction_exceeds_range() {
        let p = OpacityParams { base_bps: 10_000, step_bps: 300, cap: 40, floor_bps: 2_000 };
        // 10000 − 40 × 300 = −2000 → clamped to floor.
        assert_eq!(opacity_score_with(&p, 40).unwrap(), 2_000);
        assert_eq!(opacity_score_with(&p, 30).unwrap(), 2_000);
    }

    #[test]
    fn score_is_monotonic_non_increasing() {
        let mut prev = u32::MAX;
        for n in 0..=200u32 {
            let s = opacity_score_bps(n).unwrap();
            assert!(s <= prev, "score rose at n={n}");
            assert!(s <= 10_000);
            prev = s;
        }
    }

    #[test]
    fn score_overflow_is_an_error() {
        let p = OpacityParams { base_bps: 10_000, step_bps: u32::MAX, cap: u32::MAX, floor_bps: 0 };
        assert!(opacity_score_with(&p, u32::MAX).is_err());
    }

    #[test]
    fn leverage_tiers() {
        assert_eq!(leverage_cap(0), 5);
        assert_eq!(leverage_cap(4_000), 5);
        assert_eq!(leverage_cap(4_001), 3);
        assert_eq!(leverage_cap(7_000), 3);
        assert_eq!(leverage_cap(7_001), 2);
        assert_eq!(leverage_cap(10_000), 2);
    }

    #[test]
    fn spread_derivation() {
        assert_eq!(spread_bps(10_000), 100);
        assert_eq!(spread_bps(4_000), 40);
        assert_eq!(spread_bps(2_000), 20);
        assert_eq!(spread_bps(0), 0);
        assert_eq!(spread_bps(99), 0);
    }

    #[test]
    fn refresh_derives_all_fields() {
        let mut o = Opacity {
            feed: Pubkey::default(),
            proven_submissions: 40,
            score_bps: 0,
            leverage_cap: 0,
            spread_bps: 0,
            last_update_ts: 0,
            bump: 0,
        };
        o.refresh(123).unwrap();
        assert_eq!(o.score_bps, 4_000);
        assert_eq!(o.leverage_cap, 5);
        assert_eq!(o.spread_bps, 40);
        assert_eq!(o.last_update_ts, 123);
    }

    #[test]
    fn epoch_boundaries() {
        assert_eq!(epoch_of(0).unwrap(), 0);
        assert_eq!(epoch_of(EPOCH_SECONDS - 1).unwrap(), 0);
        assert_eq!(epoch_of(EPOCH_SECONDS).unwrap(), 1);
        assert_eq!(epoch_of(2 * EPOCH_SECONDS - 1).unwrap(), 1);
        assert_eq!(epoch_of(2 * EPOCH_SECONDS).unwrap(), 2);
        // Negative timestamps clamp to epoch 0.
        assert_eq!(epoch_of(-1).unwrap(), 0);
        assert_eq!(EPOCH_SECONDS, 2_592_000);
    }

    #[test]
    fn epoch_index_overflow_is_an_error() {
        // (u32::MAX + 1) epochs ahead does not fit in u32.
        let ts = (u32::MAX as i64 + 1) * EPOCH_SECONDS;
        assert!(matches!(epoch_of(ts), Err(ShieldError::Overflow)));
    }

    #[test]
    fn share_is_proportional() {
        assert_eq!(royalty_share(1_000, 1, 4).unwrap(), 250);
        assert_eq!(royalty_share(1_000, 3, 4).unwrap(), 750);
        assert_eq!(royalty_share(1_000, 4, 4).unwrap(), 1_000);
        assert_eq!(royalty_share(0, 2, 4).unwrap(), 0);
    }

    #[test]
    fn share_rounds_down() {
        // 100 × 1 / 3 = 33.33 → 33
        assert_eq!(royalty_share(100, 1, 3).unwrap(), 33);
        assert_eq!(royalty_share(100, 2, 3).unwrap(), 66);
    }

    #[test]
    fn share_handles_large_values_without_overflow() {
        // u64::MAX × u32::MAX / u32::MAX fits in u64 and must not overflow the intermediate.
        assert_eq!(royalty_share(u64::MAX, u32::MAX, u32::MAX).unwrap(), u64::MAX);
        assert_eq!(royalty_share(u64::MAX, 1, u32::MAX).unwrap(), u64::MAX / u32::MAX as u64);
    }

    #[test]
    fn share_rejects_inconsistent_totals() {
        assert!(matches!(royalty_share(100, 1, 0), Err(ShieldError::InvalidTotals)));
        assert!(matches!(royalty_share(100, 5, 4), Err(ShieldError::InvalidTotals)));
    }

    #[test]
    fn rounding_never_over_pays() {
        // For every split of `total` submissions among contributors, the sum of shares ≤ funded.
        for funded in [0u64, 1, 2, 7, 100, 999, 1_000_003, u64::MAX / 3, u64::MAX] {
            for n in 1..=12u32 {
                for total_each in 1..=5u32 {
                    let total = n * total_each;
                    let mut paid: u128 = 0;
                    for _ in 0..n {
                        paid += royalty_share(funded, total_each, total).unwrap() as u128;
                    }
                    assert!(paid <= funded as u128, "over-paid: funded={funded} n={n} each={total_each}");
                    // Dust is less than one base unit per contributor.
                    assert!(funded as u128 - paid < n as u128 || funded == 0);
                }
            }
        }
        // Uneven split: counts 1, 2, 4 of total 7.
        let f = 1_000u64;
        let sum = royalty_share(f, 1, 7).unwrap() + royalty_share(f, 2, 7).unwrap() + royalty_share(f, 4, 7).unwrap();
        assert!(sum <= f);
        assert_eq!(sum, 142 + 285 + 571);
    }

    #[test]
    fn claim_rejects_open_and_future_epochs() {
        // Current epoch 5: epoch 5 (open) and epoch 6 (future) cannot be claimed.
        assert!(matches!(check_claim(5, 5, false, 1, 1, 100), Err(ShieldError::EpochNotClosed)));
        assert!(matches!(check_claim(5, 6, false, 1, 1, 100), Err(ShieldError::EpochNotClosed)));
        // Epoch 4 is closed and claimable.
        assert_eq!(check_claim(5, 4, false, 1, 1, 100).unwrap(), 100);
    }

    #[test]
    fn claim_rejects_double_claim() {
        assert!(matches!(check_claim(5, 4, true, 1, 1, 100), Err(ShieldError::AlreadyClaimed)));
    }

    #[test]
    fn claim_rejects_nothing_to_claim() {
        // No submissions in that epoch.
        assert!(matches!(check_claim(5, 4, false, 0, 3, 100), Err(ShieldError::NothingToClaim)));
        // Share floors to zero (1 base unit funded across 3 submissions by one owner).
        assert!(matches!(check_claim(5, 4, false, 1, 3, 2), Err(ShieldError::NothingToClaim)));
    }

    #[test]
    fn claim_pays_proportional_share() {
        // Owner with 2 of 5 submissions, 1000 funded in that epoch.
        assert_eq!(check_claim(5, 4, false, 2, 5, 1_000).unwrap(), 400);
    }
}
