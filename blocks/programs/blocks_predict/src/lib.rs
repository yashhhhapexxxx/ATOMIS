//! blocks_predict: binary markets on each index print, priced by the pm-AMM.
//! Question: "Will feed value at round R be ≥ ref × (1 + strike_bps/1e4)?"
//! Resolution reads blocks_oracle directly. Parlays are fixed-odds against a parlay pool.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use blocks_oracle::Feed;

pub mod pmamm;

declare_id!("2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi");

pub const PM_SEED: &[u8] = b"pm";
pub const PM_VAULT_SEED: &[u8] = b"pm_vault";
pub const SHARES_SEED: &[u8] = b"shares";
pub const PARLAY_POOL_SEED: &[u8] = b"parlay_pool";
pub const PARLAY_VAULT_SEED: &[u8] = b"parlay_vault";
pub const PARLAY_SEED: &[u8] = b"parlay";
pub const USDC: f64 = 1_000_000.0;
pub const TRADE_FEE_BPS: u64 = 20; // 0.2% to the market creator / LP
pub const PARLAY_EDGE_BPS: u64 = 300; // 3% house edge on parlay odds
pub const MAX_LEGS: usize = 4;
pub const PARLAY_MAX_MULT: u64 = 25;
pub const PARLAY_MIN_LEG_P: f64 = 0.05;
/// A market whose print never arrives (feed stalled or delisted) can be voided this long after expiry.
pub const VOID_GRACE_SECS: i64 = 45 * 86_400;

#[program]
pub mod blocks_predict {
    use super::*;

    /// Create a market and seed the pm-AMM at probability `p0_bps`.
    pub fn create_market(
        ctx: Context<CreateMarket>,
        round_target: u64,
        strike_bps: i32,
        expiry_ts: i64,
        liquidity_l: u64, // L in whole USDC
        p0_bps: u16,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let feed = &ctx.accounts.feed;
        require!(round_target > feed.round, PmError::BadParams);
        require!(expiry_ts > now, PmError::BadParams);
        require!(p0_bps >= 100 && p0_bps <= 9_900 && liquidity_l > 0, PmError::BadParams);

        let l = liquidity_l as f64;
        let le = pmamm::leff(l, expiry_ts - now);
        let (d0, need) = pmamm::seed(p0_bps as f64 / 10_000.0, le);
        let seed_amount = (need * USDC).ceil() as u64 + 1;
        token::transfer(
            CpiContext::new(ctx.accounts.token_program.key(), Transfer {
                from: ctx.accounts.creator_usdc.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.creator.to_account_info(),
            }),
            seed_amount,
        )?;

        let m = &mut ctx.accounts.market;
        m.creator = ctx.accounts.creator.key();
        m.feed = feed.key();
        m.usdc_mint = ctx.accounts.usdc_mint.key();
        m.vault = ctx.accounts.vault.key();
        m.ref_value = feed.value;
        m.strike_bps = strike_bps;
        m.round_target = round_target;
        m.open_ts = now;
        m.expiry_ts = expiry_ts;
        m.l = l;
        m.d = d0;
        m.yes_out = 0;
        m.no_out = 0;
        m.volume = 0;
        m.resolved = false;
        m.voided = false;
        m.outcome_yes = false;
        m.resolved_value = 0;
        m.bump = ctx.bumps.market;
        emit!(MarketCreated { market: m.key(), feed: m.feed, round_target, strike_bps, ref_value: m.ref_value, expiry_ts, p0_bps });
        Ok(())
    }

    /// Spend `amount` USDC on YES (or NO). Slippage guard: `min_shares`.
    pub fn buy(ctx: Context<Trade>, yes: bool, amount: u64, min_shares: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &ctx.accounts.market;
        require!(!m.resolved && now < m.expiry_ts, PmError::Closed);
        // M1: once the print has landed, the outcome is known → no more trading.
        require!(ctx.accounts.feed.round < m.round_target, PmError::Closed);
        require!(ctx.accounts.feed.commits == 0, PmError::Closed); // H9: print being published
        require!(amount >= 100_000, PmError::BadParams); // ≥ $0.10
        let fee = amount * TRADE_FEE_BPS / 10_000;
        let c = (amount - fee) as f64 / USDC;
        let le = pmamm::leff(m.l, m.expiry_ts - now);
        let (nd, out) = if yes { pmamm::buy_yes(m.d, le, c) } else { pmamm::buy_no(m.d, le, c) };
        let shares = (out * USDC).floor() as u64;
        require!(shares >= min_shares, PmError::Slippage);

        token::transfer(
            CpiContext::new(ctx.accounts.token_program.key(), Transfer {
                from: ctx.accounts.user_usdc.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            }),
            amount,
        )?;
        let m = &mut ctx.accounts.market;
        m.d = nd;
        m.volume += amount;
        let s = &mut ctx.accounts.shares;
        s.owner = ctx.accounts.owner.key();
        s.market = m.key();
        if yes { s.yes += shares; m.yes_out += shares } else { s.no += shares; m.no_out += shares }
        // M2: the vault must always cover the worst-case payout.
        ctx.accounts.vault.reload()?;
        require!(ctx.accounts.vault.amount >= m.yes_out.max(m.no_out), PmError::Insolvent);
        let p = pmamm::price_yes(nd, le);
        emit!(Traded { market: m.key(), owner: s.owner, yes, buy: true, usdc: amount, shares, price_yes_bps: (p * 10_000.0) as u16 });
        Ok(())
    }

    pub fn sell(ctx: Context<Trade>, yes: bool, shares: u64, min_usdc: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &ctx.accounts.market;
        require!(!m.resolved && now < m.expiry_ts, PmError::Closed);
        require!(ctx.accounts.feed.round < m.round_target, PmError::Closed);
        require!(ctx.accounts.feed.commits == 0, PmError::Closed); // H9: print being published
        let s = &ctx.accounts.shares;
        require!(shares > 0 && shares <= if yes { s.yes } else { s.no }, PmError::NotEnoughShares);
        let le = pmamm::leff(m.l, m.expiry_ts - now);
        let k = shares as f64 / USDC;
        let (nd, back) = if yes { pmamm::sell_yes(m.d, le, k) } else { pmamm::sell_no(m.d, le, k) };
        let gross = (back * USDC).floor() as u64;
        let out = gross - gross * TRADE_FEE_BPS / 10_000;
        require!(out >= min_usdc, PmError::Slippage);
        let out = out.min(ctx.accounts.vault.amount);

        pay_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.user_usdc, &ctx.accounts.token_program, out)?;
        let m = &mut ctx.accounts.market;
        m.d = nd;
        m.volume += out;
        let s = &mut ctx.accounts.shares;
        if yes { s.yes -= shares; m.yes_out -= shares } else { s.no -= shares; m.no_out -= shares }
        ctx.accounts.vault.reload()?;
        require!(ctx.accounts.vault.amount >= m.yes_out.max(m.no_out), PmError::Insolvent);
        let p = pmamm::price_yes(nd, le);
        emit!(Traded { market: m.key(), owner: s.owner, yes, buy: false, usdc: out, shares, price_yes_bps: (p * 10_000.0) as u16 });
        Ok(())
    }

    /// Permissionless: once the oracle has reached the target round.
    pub fn resolve(ctx: Context<Resolve>) -> Result<()> {
        let feed = &ctx.accounts.feed;
        let m = &mut ctx.accounts.market;
        require!(!m.resolved, PmError::Closed);
        require!(feed.round >= m.round_target, PmError::NotReady);
        // M3: use the value finalized AT the target round, not whatever is latest.
        let v = feed.value_at(m.round_target).ok_or(PmError::NotReady)?;
        let threshold = m.ref_value as i128 * (10_000 + m.strike_bps as i128) / 10_000;
        m.outcome_yes = v as i128 >= threshold;
        m.resolved_value = v;
        m.resolved = true;
        emit!(Resolved { market: m.key(), outcome_yes: m.outcome_yes, value: v, threshold: threshold as u64 });
        Ok(())
    }

    /// Permissionless safety valve: the print this market waits for can no longer arrive
    /// (target value fell out of the feed history, or the feed stalled/was delisted for 45 days
    /// past expiry). Every YES and NO share then redeems at $0.50 — solvent because the vault
    /// always holds ≥ max(yes_out, no_out) ≥ (yes_out + no_out) / 2.
    pub fn void_market(ctx: Context<Resolve>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let feed = &ctx.accounts.feed;
        let m = &mut ctx.accounts.market;
        require!(!m.resolved, PmError::Closed);
        let lost = feed.round >= m.round_target && feed.value_at(m.round_target).is_none() && now >= m.expiry_ts;
        let stalled = feed.round < m.round_target && now >= m.expiry_ts + VOID_GRACE_SECS;
        require!(lost || stalled, PmError::NotVoidable);
        m.resolved = true;
        m.voided = true;
        m.outcome_yes = false;
        emit!(Voided { market: m.key(), feed_round: feed.round, round_target: m.round_target });
        Ok(())
    }

    /// Winning shares pay 1 USDC each (a voided market pays $0.50 per YES or NO share).
    pub fn redeem(ctx: Context<Redeem>) -> Result<()> {
        let m = &ctx.accounts.market;
        require!(m.resolved, PmError::NotReady);
        let s = &ctx.accounts.shares;
        let (yes_cut, no_cut) = if m.voided { (s.yes, s.no) } else if m.outcome_yes { (s.yes, 0) } else { (0, s.no) };
        let owed = if m.voided { (s.yes + s.no) / 2 } else { yes_cut + no_cut };
        let pay = owed.min(ctx.accounts.vault.amount);
        if pay > 0 {
            pay_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.user_usdc, &ctx.accounts.token_program, pay)?;
        }
        let m = &mut ctx.accounts.market;
        m.yes_out = m.yes_out.saturating_sub(yes_cut);
        m.no_out = m.no_out.saturating_sub(no_cut);
        Ok(())
    }

    /// Creator takes back what is left after every winning share is covered.
    pub fn sweep(ctx: Context<Sweep>) -> Result<()> {
        let m = &ctx.accounts.market;
        require!(m.resolved, PmError::NotReady);
        let owed = if m.voided { (m.yes_out + m.no_out + 1) / 2 } else if m.outcome_yes { m.yes_out } else { m.no_out };
        let free = ctx.accounts.vault.amount.saturating_sub(owed);
        if free > 0 {
            pay_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.creator_usdc, &ctx.accounts.token_program, free)?;
        }
        Ok(())
    }

    // ---------------- parlays ----------------

    pub fn init_parlay_pool(ctx: Context<InitParlayPool>) -> Result<()> {
        let p = &mut ctx.accounts.pool;
        p.admin = ctx.accounts.admin.key();
        p.usdc_mint = ctx.accounts.usdc_mint.key();
        p.vault = ctx.accounts.vault.key();
        p.reserved = 0;
        p.bump = ctx.bumps.pool;
        Ok(())
    }

    /// Fixed-odds parlay: payout = stake × Π(1/p_i) × (1 − edge). Leg markets via remaining_accounts.
    pub fn create_parlay<'info>(ctx: Context<'info, CreateParlay<'info>>, nonce: u64, picks: Vec<bool>, stake: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(picks.len() >= 2 && picks.len() <= MAX_LEGS && picks.len() == ctx.remaining_accounts.len(), PmError::BadParams);
        require!(stake >= 1_000_000, PmError::BadParams);
        let mut odds = 1.0f64;
        let mut legs = [Pubkey::default(); MAX_LEGS];
        let mut feeds: Vec<Pubkey> = Vec::with_capacity(MAX_LEGS);
        for (i, ai) in ctx.remaining_accounts.iter().enumerate() {
            require_keys_eq!(*ai.owner, crate::ID, PmError::BadParams);
            let m = PmMarket::try_deserialize(&mut &ai.try_borrow_data()?[..])?;
            require!(!m.resolved && now < m.expiry_ts, PmError::Closed);
            require!(!legs.contains(ai.key), PmError::BadParams);
            // M4: legs on the same feed are correlated → independent odds would be wrong.
            require!(!feeds.contains(&m.feed), PmError::CorrelatedLegs);
            feeds.push(m.feed);
            let p = pmamm::price_yes(m.d, pmamm::leff(m.l, m.expiry_ts - now));
            let pick_p = if picks[i] { p } else { 1.0 - p };
            odds *= 1.0 / pick_p.max(PARLAY_MIN_LEG_P);
            legs[i] = *ai.key;
        }
        let payout = ((stake as f64 * odds * (10_000 - PARLAY_EDGE_BPS) as f64 / 10_000.0) as u64).min(stake * PARLAY_MAX_MULT);
        let pool = &ctx.accounts.pool;
        require!(pool.reserved + payout <= ctx.accounts.vault.amount + stake, PmError::PoolFull);

        token::transfer(
            CpiContext::new(ctx.accounts.token_program.key(), Transfer {
                from: ctx.accounts.user_usdc.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            }),
            stake,
        )?;
        ctx.accounts.pool.reserved += payout;
        let pl = &mut ctx.accounts.parlay;
        pl.owner = ctx.accounts.owner.key();
        pl.nonce = nonce;
        pl.n = picks.len() as u8;
        pl.legs = legs;
        let mut pk = [false; MAX_LEGS];
        pk[..picks.len()].copy_from_slice(&picks);
        pl.picks = pk;
        pl.stake = stake;
        pl.payout = payout;
        pl.settled = false;
        emit!(ParlayCreated { parlay: pl.key(), owner: pl.owner, legs: pl.n, stake, payout });
        Ok(())
    }

    /// Permissionless once every leg is resolved. Pays the owner if all picks hit.
    pub fn settle_parlay<'info>(ctx: Context<'info, SettleParlay<'info>>) -> Result<()> {
        let pl = &ctx.accounts.parlay;
        require!(!pl.settled, PmError::Closed);
        require!(ctx.remaining_accounts.len() == pl.n as usize, PmError::BadParams);
        let mut won = true;
        let mut void = false;
        for (i, ai) in ctx.remaining_accounts.iter().enumerate() {
            require_keys_eq!(*ai.key, pl.legs[i], PmError::BadParams);
            let m = PmMarket::try_deserialize(&mut &ai.try_borrow_data()?[..])?;
            require!(m.resolved, PmError::NotReady);
            if m.voided { void = true; } else if m.outcome_yes != pl.picks[i] { won = false; }
        }
        let payout = pl.payout;
        // a leg that can never resolve → the bet is off: refund the stake
        let pay = if void { pl.stake } else if won { payout } else { 0 };
        if pay > 0 {
            let pool = &ctx.accounts.pool;
            let mint = pool.usdc_mint;
            let seeds: &[&[u8]] = &[PARLAY_POOL_SEED, mint.as_ref(), &[pool.bump]];
            token::transfer(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.owner_usdc.to_account_info(),
                    authority: ctx.accounts.pool.to_account_info(),
                }, &[seeds]),
                pay.min(ctx.accounts.vault.amount),
            )?;
        }
        ctx.accounts.pool.reserved = ctx.accounts.pool.reserved.saturating_sub(payout);
        ctx.accounts.parlay.settled = true;
        emit!(ParlaySettled { parlay: ctx.accounts.parlay.key(), won: won && !void, payout: pay });
        Ok(())
    }
}

fn pay_from_vault<'info>(
    m: &Box<Account<'info, PmMarket>>,
    vault: &Box<Account<'info, TokenAccount>>,
    to: &Box<Account<'info, TokenAccount>>,
    tp: &Program<'info, Token>,
    amount: u64,
) -> Result<()> {
    let feed = m.feed;
    let rt = m.round_target.to_le_bytes();
    let sk = m.strike_bps.to_le_bytes();
    let seeds: &[&[u8]] = &[PM_SEED, feed.as_ref(), &rt, &sk, &[m.bump]];
    token::transfer(
        CpiContext::new_with_signer(tp.key(), Transfer {
            from: vault.to_account_info(),
            to: to.to_account_info(),
            authority: m.to_account_info(),
        }, &[seeds]),
        amount,
    )
}

// ---------------- state ----------------

#[account]
#[derive(InitSpace)]
pub struct PmMarket {
    pub creator: Pubkey,
    pub feed: Pubkey,
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub ref_value: u64,
    pub strike_bps: i32,
    pub round_target: u64,
    pub open_ts: i64,
    pub expiry_ts: i64,
    /// pm-AMM liquidity parameter (USDC units)
    pub l: f64,
    /// pm-AMM score state d = y − x (USDC units)
    pub d: f64,
    pub yes_out: u64,
    pub no_out: u64,
    pub volume: u64,
    pub resolved: bool,
    pub outcome_yes: bool,
    pub resolved_value: u64,
    pub bump: u8,
    /// set by void_market: every share redeems at $0.50
    pub voided: bool,
}

#[account]
#[derive(InitSpace)]
pub struct UserShares {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub yes: u64,
    pub no: u64,
}

#[account]
#[derive(InitSpace)]
pub struct ParlayPool {
    pub admin: Pubkey,
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub reserved: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Parlay {
    pub owner: Pubkey,
    pub nonce: u64,
    pub n: u8,
    pub legs: [Pubkey; MAX_LEGS],
    pub picks: [bool; MAX_LEGS],
    pub stake: u64,
    pub payout: u64,
    pub settled: bool,
}

// ---------------- contexts ----------------

#[derive(Accounts)]
#[instruction(round_target: u64, strike_bps: i32)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    pub feed: Box<Account<'info, Feed>>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(init, payer = creator, space = 8 + PmMarket::INIT_SPACE,
              seeds = [PM_SEED, feed.key().as_ref(), &round_target.to_le_bytes(), &strike_bps.to_le_bytes()], bump)]
    pub market: Box<Account<'info, PmMarket>>,
    #[account(init, payer = creator, seeds = [PM_VAULT_SEED, market.key().as_ref()], bump,
              token::mint = usdc_mint, token::authority = market)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = usdc_mint, token::authority = creator)]
    pub creator_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Trade<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = vault, has_one = feed)]
    pub market: Box<Account<'info, PmMarket>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(init_if_needed, payer = owner, space = 8 + UserShares::INIT_SPACE,
              seeds = [SHARES_SEED, market.key().as_ref(), owner.key().as_ref()], bump)]
    pub shares: Account<'info, UserShares>,
    #[account(mut, token::mint = market.usdc_mint, token::authority = owner)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Resolve<'info> {
    #[account(mut, has_one = feed)]
    pub market: Box<Account<'info, PmMarket>>,
    pub feed: Box<Account<'info, Feed>>,
}

#[derive(Accounts)]
pub struct Redeem<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub market: Box<Account<'info, PmMarket>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, close = owner, has_one = owner, has_one = market,
              seeds = [SHARES_SEED, market.key().as_ref(), owner.key().as_ref()], bump)]
    pub shares: Account<'info, UserShares>,
    #[account(mut, token::mint = market.usdc_mint)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Sweep<'info> {
    pub creator: Signer<'info>,
    #[account(mut, has_one = vault, has_one = creator)]
    pub market: Box<Account<'info, PmMarket>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = market.usdc_mint)]
    pub creator_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct InitParlayPool<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(init, payer = admin, space = 8 + ParlayPool::INIT_SPACE, seeds = [PARLAY_POOL_SEED, usdc_mint.key().as_ref()], bump)]
    pub pool: Account<'info, ParlayPool>,
    #[account(init, payer = admin, seeds = [PARLAY_VAULT_SEED, pool.key().as_ref()], bump,
              token::mint = usdc_mint, token::authority = pool)]
    pub vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct CreateParlay<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub pool: Account<'info, ParlayPool>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = owner, space = 8 + Parlay::INIT_SPACE,
              seeds = [PARLAY_SEED, owner.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub parlay: Account<'info, Parlay>,
    #[account(mut, token::mint = pool.usdc_mint, token::authority = owner)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SettleParlay<'info> {
    #[account(mut, has_one = vault)]
    pub pool: Account<'info, ParlayPool>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    /// closed after settling: rent goes back to the bettor
    #[account(mut, close = owner, has_one = owner)]
    pub parlay: Account<'info, Parlay>,
    /// CHECK: rent receiver, must be the parlay's owner (has_one above)
    #[account(mut)]
    pub owner: UncheckedAccount<'info>,
    #[account(mut, token::mint = pool.usdc_mint, constraint = owner_usdc.owner == parlay.owner @ PmError::BadParams)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

// ---------------- events / errors ----------------

#[event]
pub struct MarketCreated { pub market: Pubkey, pub feed: Pubkey, pub round_target: u64, pub strike_bps: i32, pub ref_value: u64, pub expiry_ts: i64, pub p0_bps: u16 }
#[event]
pub struct Traded { pub market: Pubkey, pub owner: Pubkey, pub yes: bool, pub buy: bool, pub usdc: u64, pub shares: u64, pub price_yes_bps: u16 }
#[event]
pub struct Resolved { pub market: Pubkey, pub outcome_yes: bool, pub value: u64, pub threshold: u64 }
#[event]
pub struct Voided { pub market: Pubkey, pub feed_round: u64, pub round_target: u64 }
#[event]
pub struct ParlayCreated { pub parlay: Pubkey, pub owner: Pubkey, pub legs: u8, pub stake: u64, pub payout: u64 }
#[event]
pub struct ParlaySettled { pub parlay: Pubkey, pub won: bool, pub payout: u64 }

#[error_code]
pub enum PmError {
    #[msg("Bad parameters")] BadParams,
    #[msg("Market closed")] Closed,
    #[msg("Slippage exceeded")] Slippage,
    #[msg("Not enough shares")] NotEnoughShares,
    #[msg("Oracle has not reached the target round")] NotReady,
    #[msg("Parlay pool cannot cover this payout")] PoolFull,
    #[msg("Market vault would not cover all winning shares")] Insolvent,
    #[msg("Parlay legs must be on different tiles")] CorrelatedLegs,
    #[msg("Market can still resolve: not voidable yet")] NotVoidable,
}
