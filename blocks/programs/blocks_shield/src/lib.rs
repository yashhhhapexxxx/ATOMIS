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
//!    which drives the tile's "opacity score" in the UI and future data royalties.
use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};
use blocks_oracle::Feed;
use blocks_perps::program::BlocksPerps;
use blocks_perps::Market;

declare_id!("2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu");

pub const SHIELD_CONFIG_SEED: &[u8] = b"shield_config";
pub const PROOF_SEED: &[u8] = b"owner_proof";
pub const STATS_SEED: &[u8] = b"feed_stats";
pub const DATA_SEED: &[u8] = b"data";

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
    pub fn submit_data(ctx: Context<SubmitData>, period: u32, value_commitment: [u8; 32]) -> Result<()> {
        require_keys_eq!(ctx.accounts.attestor.key(), ctx.accounts.config.attestor, ShieldError::Unauthorized);
        let d = &mut ctx.accounts.data;
        d.owner = ctx.accounts.owner.key();
        d.feed = ctx.accounts.proof.feed;
        d.period = period;
        d.value_commitment = value_commitment;
        let s = &mut ctx.accounts.stats;
        s.data_points += 1;
        ctx.accounts.proof.data_points += 1;
        Ok(())
    }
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

#[derive(Accounts)]
#[instruction(period: u32)]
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
    pub system_program: Program<'info, System>,
}

#[event]
pub struct OwnerProven { pub owner: Pubkey, pub feed: Pubkey, pub lo: u64, pub hi: u64 }
#[event]
pub struct ShieldOpened { pub owner: Pubkey, pub feed: Pubkey, pub notional: u64, pub collateral: u64, pub leverage: u8 }

#[error_code]
pub enum ShieldError {
    #[msg("Unauthorized attestor")] Unauthorized,
    #[msg("Bad range or ratio")] BadRange,
}
