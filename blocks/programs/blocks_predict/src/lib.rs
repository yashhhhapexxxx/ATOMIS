//! blocks_predict: binary markets on each index print, priced by the pm-AMM.
//! Question: "Will feed value at round R be ≥ ref × (1 + strike_bps/1e4)?"
//! Resolution reads blocks_oracle directly. Parlays are fixed-odds against a parlay pool.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use solana_sha256_hasher::hashv;
use blocks_oracle::Feed;

pub mod pmamm;

declare_id!("2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi");

pub const PM_SEED: &[u8] = b"pm";
pub const PM_VAULT_SEED: &[u8] = b"pm_vault";
pub const SHARES_SEED: &[u8] = b"shares";
pub const PARLAY_POOL_SEED: &[u8] = b"parlay_pool";
pub const PARLAY_VAULT_SEED: &[u8] = b"parlay_vault";
pub const PARLAY_SEED: &[u8] = b"parlay";
pub const SEALED_SEED: &[u8] = b"sealed";
pub const USDC: f64 = 1_000_000.0;
pub const MIN_TRADE: u64 = 100_000; // $0.10
pub const TRADE_FEE_BPS: u64 = 20; // 0.2% to the market creator / LP
pub const PARLAY_EDGE_BPS: u64 = 300; // 3% house edge on parlay odds
pub const MAX_LEGS: usize = 4;
pub const PARLAY_MAX_MULT: u64 = 25;
pub const PARLAY_MIN_LEG_P: f64 = 0.05;
/// A market whose print never arrives (feed stalled or delisted) can be voided this long after expiry.
pub const VOID_GRACE_SECS: i64 = 45 * 86_400;
/// Parlay reference price (PmMarket::ref_p) refresh interval. A reference snapshot is taken from the
/// pre-trade price only when a trade arrives at least this long after the previous snapshot. A price
/// push therefore has to survive for at least one full interval before a parlay can be priced off it,
/// so manipulation costs real money (the pushed position is held through the interval). Limitation:
/// one snapshot is kept, so a push can outlive its unwind in `ref_p`. Legs are therefore priced at
/// the LESS favourable of the reference and the live price (`leg_pick_prob_safe`): a stale pushed
/// reference only pays out if the push is still held, at real cost, when the parlay is opened.
pub const REF_INTERVAL_SECS: i64 = 3_600;
/// Sealed-bet reveal guard: a reveal fills only if it gets at least this share (bps) of the shares the
/// same order would get at the reference price. A searcher who front-runs a visible reveal can then
/// extract at most this much, whatever `min_shares` the bettor chose. A reveal refused because the
/// market genuinely moved can be retried after the reference refreshes, or refunded after expiry.
pub const REVEAL_MIN_FILL_BPS: u64 = 9_800;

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
        m.last_trade_slot = 0;
        m.outcome_yes = false;
        m.resolved_value = 0;
        m.sealed_deposits = 0;
        m.ref_p = pmamm::price_yes(d0, le);
        m.ref_ts = now;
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
        require!(amount >= MIN_TRADE, PmError::BadParams); // ≥ $0.10
        let (nd, shares) = quote_buy(m, now, yes, amount, min_shares)?;

        token::transfer(
            CpiContext::new(ctx.accounts.token_program.key(), Transfer {
                from: ctx.accounts.user_usdc.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            }),
            amount,
        )?;
        let owner = ctx.accounts.owner.key();
        let market = ctx.accounts.market.key();
        let m = &mut ctx.accounts.market;
        snapshot_ref(m, now);
        let s = &mut ctx.accounts.shares;
        apply_buy(m, s, market, owner, yes, amount, shares, nd)?;
        // M2: the vault must always cover the worst-case payout (sealed deposits are not collateral).
        ctx.accounts.vault.reload()?;
        require!(free_vault(ctx.accounts.vault.amount, m.sealed_deposits) >= m.yes_out.max(m.no_out), PmError::Insolvent);
        let le = pmamm::leff(m.l, m.expiry_ts - now);
        let p = pmamm::price_yes(nd, le);
        emit!(Traded { market: m.key(), owner, yes, buy: true, usdc: amount, shares, price_yes_bps: (p * 10_000.0) as u16 });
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
        let out = out.min(free_vault(ctx.accounts.vault.amount, m.sealed_deposits));

        pay_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.user_usdc, &ctx.accounts.token_program, out)?;
        let m = &mut ctx.accounts.market;
        snapshot_ref(m, now);
        m.d = nd;
        m.volume += out;
        m.last_trade_slot = Clock::get()?.slot;
        let s = &mut ctx.accounts.shares;
        if yes { s.yes -= shares; m.yes_out -= shares } else { s.no -= shares; m.no_out -= shares }
        ctx.accounts.vault.reload()?;
        require!(free_vault(ctx.accounts.vault.amount, m.sealed_deposits) >= m.yes_out.max(m.no_out), PmError::Insolvent);
        let p = pmamm::price_yes(nd, le);
        emit!(Traded { market: m.key(), owner: s.owner, yes, buy: false, usdc: out, shares, price_yes_bps: (p * 10_000.0) as u16 });
        Ok(())
    }

    // ---------------- sealed bets ----------------
    // A sealed bet hides direction and size until reveal. The full `deposit` is escrowed in the
    // market vault at commit time; shares are credited only on reveal, so the pm-AMM price does
    // not reflect sealed bets until they are revealed (frontends: "pending bets not reflected in price").

    /// Commit `commit_hash = sha256(yes || amount || min_shares || salt || owner)` and escrow `deposit`.
    pub fn commit_bet(ctx: Context<CommitBet>, nonce: u64, commit_hash: [u8; 32], deposit: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &ctx.accounts.market;
        require!(!m.resolved && now < m.expiry_ts, PmError::Closed);
        require!(ctx.accounts.feed.round < m.round_target, PmError::Closed);
        require!(deposit >= MIN_TRADE, PmError::BadParams);

        token::transfer(
            CpiContext::new(ctx.accounts.token_program.key(), Transfer {
                from: ctx.accounts.user_usdc.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            }),
            deposit,
        )?;
        let market = ctx.accounts.market.key();
        let owner = ctx.accounts.owner.key();
        let sb = &mut ctx.accounts.sealed;
        sb.owner = owner;
        sb.market = market;
        sb.nonce = nonce;
        sb.commit_hash = commit_hash;
        sb.deposit = deposit;
        sb.revealed = false;
        sb.bump = ctx.bumps.sealed;
        let m = &mut ctx.accounts.market;
        m.sealed_deposits += deposit;
        emit!(SealedCommitted { market, owner, nonce, deposit });
        Ok(())
    }

    /// Reveal a sealed bet while the market is open (before expiry and before the print).
    /// Runs the same pm-AMM buy as `buy`; the unused part of the deposit is refunded.
    pub fn reveal_bet(
        ctx: Context<RevealBet>,
        nonce: u64,
        yes: bool,
        amount: u64,
        min_shares: u64,
        salt: [u8; 32],
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &ctx.accounts.market;
        // A late reveal after the outcome is known would let the owner pick the winning side: refuse it.
        require!(
            sealed_reveal_allowed(m.resolved, now, m.expiry_ts, ctx.accounts.feed.round, m.round_target),
            PmError::Closed
        );
        require!(ctx.accounts.feed.commits == 0, PmError::Closed); // H9: print being published
        let sb = &ctx.accounts.sealed;
        require!(!sb.revealed, PmError::AlreadyRevealed);
        require!(amount >= MIN_TRADE && amount <= sb.deposit, PmError::BadParams);
        require!(
            verify_commit(&sb.commit_hash, yes, amount, min_shares, &salt, &sb.owner),
            PmError::BadReveal
        );
        let deposit = sb.deposit;
        let refund = deposit - amount;
        let (nd, shares) = quote_buy(m, now, yes, amount, min_shares)?;
        require!(shares >= fair_reveal_floor(m.ref_p, m.l, m.expiry_ts - now, yes, amount), PmError::Slippage);

        // Return the unused deposit. The `amount` part stays in the vault as pm-AMM collateral.
        if refund > 0 {
            pay_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.user_usdc, &ctx.accounts.token_program, refund)?;
        }
        let owner = ctx.accounts.owner.key();
        let market = ctx.accounts.market.key();
        let m = &mut ctx.accounts.market;
        m.sealed_deposits -= deposit;
        snapshot_ref(m, now);
        let s = &mut ctx.accounts.shares;
        apply_buy(m, s, market, owner, yes, amount, shares, nd)?;
        ctx.accounts.vault.reload()?;
        // M2 still holds: sealed escrow is excluded from the collateral check.
        require!(free_vault(ctx.accounts.vault.amount, m.sealed_deposits) >= m.yes_out.max(m.no_out), PmError::Insolvent);
        let sb = &mut ctx.accounts.sealed;
        sb.revealed = true;
        let le = pmamm::leff(m.l, m.expiry_ts - now);
        let p = pmamm::price_yes(nd, le);
        emit!(SealedRevealed { market, owner, nonce, yes, amount, shares, refund });
        emit!(Traded { market, owner, yes, buy: true, usdc: amount, shares, price_yes_bps: (p * 10_000.0) as u16 });
        Ok(())
    }

    /// After expiry, an owner who never revealed reclaims the full escrowed deposit.
    pub fn refund_sealed(ctx: Context<RefundSealed>, nonce: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let sb = &ctx.accounts.sealed;
        require!(sealed_refund_allowed(now, ctx.accounts.market.expiry_ts, sb.revealed), PmError::RefundNotYet);
        let deposit = sb.deposit;
        pay_from_vault(&ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.user_usdc, &ctx.accounts.token_program, deposit)?;
        let m = &mut ctx.accounts.market;
        m.sealed_deposits -= deposit;
        emit!(SealedRefunded { market: m.key(), owner: ctx.accounts.owner.key(), nonce, deposit });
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
        // P2: a paused print is pending, not missing. Voiding it would let losers refund at $0.50.
        require!(
            is_voidable(feed.round, m.round_target, feed.paused, feed.value_at(m.round_target).is_some(), now, m.expiry_ts),
            PmError::NotVoidable
        );
        m.resolved = true;
        m.voided = true;
        m.outcome_yes = false;
        emit!(Voided { market: m.key(), feed_round: feed.round, round_target: m.round_target });
        Ok(())
    }

    /// Winning shares pay 1 USDC each (a voided market pays $0.50 per YES or NO share).
    pub fn redeem(ctx: Context<Redeem>) -> Result<()> {
        let s = &ctx.accounts.shares;
        let (yes, no) = (s.yes, s.no);
        let (owner, market_key) = (s.owner, ctx.accounts.market.key());
        let payout = do_redeem(&mut ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.shares, &ctx.accounts.user_usdc, &ctx.accounts.token_program)?;
        emit!(Redeemed { market: market_key, owner, yes, no, payout, outcome_yes: ctx.accounts.market.outcome_yes, voided: ctx.accounts.market.voided });
        Ok(())
    }

    /// Permissionless payout after resolution. Anyone (normally the keeper) can call it, but the USDC can only
    /// go to a token account owned by the shares' owner, and the closed account's rent goes back to the owner.
    pub fn redeem_for(ctx: Context<RedeemFor>) -> Result<()> {
        let s = &ctx.accounts.shares;
        let (yes, no) = (s.yes, s.no);
        let (owner, market_key) = (s.owner, ctx.accounts.market.key());
        let payout = do_redeem(&mut ctx.accounts.market, &ctx.accounts.vault, &ctx.accounts.shares, &ctx.accounts.owner_usdc, &ctx.accounts.token_program)?;
        emit!(Redeemed { market: market_key, owner, yes, no, payout, outcome_yes: ctx.accounts.market.outcome_yes, voided: ctx.accounts.market.voided });
        Ok(())
    }

    /// Creator takes back what is left after every winning share is covered.
    pub fn sweep(ctx: Context<Sweep>) -> Result<()> {
        let m = &ctx.accounts.market;
        require!(m.resolved, PmError::NotReady);
        let owed = if m.voided { (m.yes_out + m.no_out + 1) / 2 } else if m.outcome_yes { m.yes_out } else { m.no_out };
        // unrevealed sealed deposits are refundable liabilities, never creator funds
        let free = free_vault(ctx.accounts.vault.amount, m.sealed_deposits).saturating_sub(owed);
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
        let slot = Clock::get()?.slot;
        require!(picks.len() >= 2 && picks.len() <= MAX_LEGS && picks.len() == ctx.remaining_accounts.len(), PmError::BadParams);
        require!(stake >= 1_000_000, PmError::BadParams);
        let mut odds = 1.0f64;
        let mut legs = [Pubkey::default(); MAX_LEGS];
        let mut feeds: Vec<Pubkey> = Vec::with_capacity(MAX_LEGS);
        for (i, ai) in ctx.remaining_accounts.iter().enumerate() {
            require_keys_eq!(*ai.owner, crate::ID, PmError::BadParams);
            let m = PmMarket::try_deserialize(&mut &ai.try_borrow_data()?[..])?;
            require!(!m.resolved && now < m.expiry_ts, PmError::Closed);
            // P3: a leg traded in this slot could be pushed by a same-block trade. Refuse it.
            require!(m.last_trade_slot < slot, PmError::Closed);
            require!(!legs.contains(ai.key), PmError::BadParams);
            // M4: legs on the same feed are correlated → independent odds would be wrong.
            require!(!feeds.contains(&m.feed), PmError::CorrelatedLegs);
            feeds.push(m.feed);
            // Priced from the reference snapshot, never the live pm-AMM price (see REF_INTERVAL_SECS).
            let live_p = pmamm::price_yes(m.d, pmamm::leff(m.l, m.expiry_ts - now));
            let pick_p = leg_pick_prob_safe(m.ref_p, live_p, picks[i]);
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

/// Pure pm-AMM quote shared by `buy` and `reveal_bet`. Returns (new score d, shares out).
fn quote_buy(m: &PmMarket, now: i64, yes: bool, amount: u64, min_shares: u64) -> Result<(f64, u64)> {
    let fee = amount * TRADE_FEE_BPS / 10_000;
    let c = (amount - fee) as f64 / USDC;
    let le = pmamm::leff(m.l, m.expiry_ts - now);
    let (nd, out) = if yes { pmamm::buy_yes(m.d, le, c) } else { pmamm::buy_no(m.d, le, c) };
    let shares = (out * USDC).floor() as u64;
    require!(shares >= min_shares, PmError::Slippage);
    Ok((nd, shares))
}

/// Minimum shares a reveal must receive: REVEAL_MIN_FILL_BPS of the fill the same order gets when the
/// pool sits at the reference price (own price impact included, so large bets are not refused for it).
pub fn fair_reveal_floor(ref_p: f64, l: f64, secs_left: i64, yes: bool, amount: u64) -> u64 {
    let fee = amount * TRADE_FEE_BPS / 10_000;
    let c = (amount - fee) as f64 / USDC;
    let le = pmamm::leff(l, secs_left);
    let (d_ref, _) = pmamm::seed(ref_p.clamp(0.001, 0.999), le);
    let (_, out) = if yes { pmamm::buy_yes(d_ref, le, c) } else { pmamm::buy_no(d_ref, le, c) };
    ((out * USDC).floor() * REVEAL_MIN_FILL_BPS as f64 / 10_000.0) as u64
}

/// Reference-price update rule. Returns the new (ref_p, ref_ts). The snapshot is the price BEFORE the
/// trade and is taken only once `REF_INTERVAL_SECS` has elapsed since the last snapshot.
pub fn next_ref(ref_p: f64, ref_ts: i64, pre_trade_p: f64, now: i64) -> (f64, i64) {
    if now - ref_ts >= REF_INTERVAL_SECS { (pre_trade_p, now) } else { (ref_p, ref_ts) }
}

/// Snapshot the reference price from the market's current (pre-trade) state, if due.
fn snapshot_ref(m: &mut PmMarket, now: i64) {
    let pre = pmamm::price_yes(m.d, pmamm::leff(m.l, m.expiry_ts - now));
    let (p, ts) = next_ref(m.ref_p, m.ref_ts, pre, now);
    m.ref_p = p;
    m.ref_ts = ts;
}

/// Probability of the picked outcome for one parlay leg, from the YES reference price.
pub fn leg_pick_prob(ref_p: f64, pick_yes: bool) -> f64 {
    if pick_yes { ref_p } else { 1.0 - ref_p }
}

/// Conservative leg probability: the higher of the reference and live probability for the pick,
/// which gives the lower odds. Neither a stale reference nor a same-interval live push can inflate odds.
pub fn leg_pick_prob_safe(ref_p: f64, live_p: f64, pick_yes: bool) -> f64 {
    leg_pick_prob(ref_p, pick_yes).max(leg_pick_prob(live_p, pick_yes))
}

/// Predicate for a market whose print can no longer arrive. A paused print is pending, not lost (P2).
pub fn is_lost(feed_round: u64, round_target: u64, paused: bool, value_present: bool, now: i64, expiry: i64) -> bool {
    feed_round >= round_target && !paused && !value_present && now >= expiry
}

/// Full void condition used by `void_market`: the print is lost, or the feed stalled past the grace period.
pub fn is_voidable(feed_round: u64, round_target: u64, paused: bool, value_present: bool, now: i64, expiry: i64) -> bool {
    is_lost(feed_round, round_target, paused, value_present, now, expiry)
        || (feed_round < round_target && now >= expiry + VOID_GRACE_SECS)
}

/// Shared state transition for a completed buy: moves the pm-AMM score and credits shares.
fn apply_buy(m: &mut PmMarket, s: &mut UserShares, market: Pubkey, owner: Pubkey, yes: bool, amount: u64, shares: u64, nd: f64) -> Result<()> {
    m.d = nd;
    m.volume += amount;
    m.last_trade_slot = Clock::get()?.slot;
    s.owner = owner;
    s.market = market;
    if yes { s.yes += shares; m.yes_out += shares } else { s.no += shares; m.no_out += shares }
    Ok(())
}

/// Vault balance that is free for payouts: sealed escrow belongs to unrevealed bettors.
pub fn free_vault(vault_amount: u64, sealed_deposits: u64) -> u64 {
    vault_amount.saturating_sub(sealed_deposits)
}

/// sha256(yes_flag || amount_le || min_shares_le || salt || owner), the sealed-bet commitment.
pub fn sealed_commit_hash(yes: bool, amount: u64, min_shares: u64, salt: &[u8; 32], owner: &Pubkey) -> [u8; 32] {
    let (a, b, c) = (amount.to_le_bytes(), min_shares.to_le_bytes(), [yes as u8]);
    hashv(&[&c[..], &a[..], &b[..], &salt[..], owner.as_ref()]).to_bytes()
}

pub fn verify_commit(expected: &[u8; 32], yes: bool, amount: u64, min_shares: u64, salt: &[u8; 32], owner: &Pubkey) -> bool {
    sealed_commit_hash(yes, amount, min_shares, salt, owner) == *expected
}

/// Reveal is allowed only while the market is open: not resolved, before expiry, before the print.
pub fn sealed_reveal_allowed(resolved: bool, now: i64, expiry_ts: i64, feed_round: u64, round_target: u64) -> bool {
    !resolved && now < expiry_ts && feed_round < round_target
}

/// Refund only after expiry and only if the bet was never revealed.
pub fn sealed_refund_allowed(now: i64, expiry_ts: i64, revealed: bool) -> bool {
    now >= expiry_ts && !revealed
}

/// Shared payout for `redeem` and `redeem_for`: pays what the shares are owed (from the vault) and releases them
/// from the market's outstanding totals. The shares account itself is closed by the caller's `close = owner`.
fn do_redeem<'info>(
    market: &mut Box<Account<'info, PmMarket>>,
    vault: &Box<Account<'info, TokenAccount>>,
    shares: &Account<'info, UserShares>,
    dest: &Box<Account<'info, TokenAccount>>,
    tp: &Program<'info, Token>,
) -> Result<u64> {
    require!(market.resolved, PmError::NotReady);
    let s = shares;
    let (yes_cut, no_cut) = if market.voided { (s.yes, s.no) } else if market.outcome_yes { (s.yes, 0) } else { (0, s.no) };
    let owed = if market.voided { (s.yes + s.no) / 2 } else { yes_cut + no_cut };
    let pay = owed.min(free_vault(vault.amount, market.sealed_deposits));
    if pay > 0 {
        pay_from_vault(market, vault, dest, tp, pay)?;
    }
    market.yes_out = market.yes_out.saturating_sub(yes_cut);
    market.no_out = market.no_out.saturating_sub(no_cut);
    Ok(pay)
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
    /// slot of the last buy/sell. Parlays refuse legs priced in the same slot as a trade (P3).
    pub last_trade_slot: u64,
    /// escrowed deposits of sealed bets not yet revealed or refunded. Liability, not collateral.
    pub sealed_deposits: u64,
    /// Parlay reference price: YES price snapshot taken from the pre-trade state. Refreshed by a
    /// buy/sell/reveal only when `REF_INTERVAL_SECS` has passed since `ref_ts`. Parlays price legs from this.
    pub ref_p: f64,
    /// unix time of the last reference snapshot
    pub ref_ts: i64,
}

#[account]
#[derive(InitSpace)]
pub struct SealedBet {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub nonce: u64,
    /// sha256(yes || amount || min_shares || salt || owner)
    pub commit_hash: [u8; 32],
    /// full USDC escrowed in the market vault at commit
    pub deposit: u64,
    pub revealed: bool,
    pub bump: u8,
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
#[instruction(nonce: u64)]
pub struct CommitBet<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = vault, has_one = feed)]
    pub market: Box<Account<'info, PmMarket>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = owner, space = 8 + SealedBet::INIT_SPACE,
              seeds = [SEALED_SEED, market.key().as_ref(), owner.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub sealed: Account<'info, SealedBet>,
    #[account(mut, token::mint = market.usdc_mint, token::authority = owner)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct RevealBet<'info> {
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
    #[account(mut, has_one = owner, has_one = market,
              seeds = [SEALED_SEED, market.key().as_ref(), owner.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub sealed: Account<'info, SealedBet>,
    #[account(mut, token::mint = market.usdc_mint, token::authority = owner)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct RefundSealed<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub market: Box<Account<'info, PmMarket>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    /// closed after refund: rent goes back to the owner
    #[account(mut, close = owner, has_one = owner, has_one = market,
              seeds = [SEALED_SEED, market.key().as_ref(), owner.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub sealed: Account<'info, SealedBet>,
    #[account(mut, token::mint = market.usdc_mint, token::authority = owner)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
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
pub struct RedeemFor<'info> {
    /// CHECK: rent receiver; must be the shares' owner (has_one on `shares`)
    #[account(mut)]
    pub owner: UncheckedAccount<'info>,
    #[account(mut, has_one = vault)]
    pub market: Box<Account<'info, PmMarket>>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, close = owner, has_one = owner, has_one = market,
              seeds = [SHARES_SEED, market.key().as_ref(), owner.key().as_ref()], bump)]
    pub shares: Account<'info, UserShares>,
    #[account(mut, token::mint = market.usdc_mint, constraint = owner_usdc.owner == owner.key() @ PmError::BadParams)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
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
pub struct SealedCommitted { pub market: Pubkey, pub owner: Pubkey, pub nonce: u64, pub deposit: u64 }
#[event]
pub struct SealedRevealed { pub market: Pubkey, pub owner: Pubkey, pub nonce: u64, pub yes: bool, pub amount: u64, pub shares: u64, pub refund: u64 }
#[event]
pub struct SealedRefunded { pub market: Pubkey, pub owner: Pubkey, pub nonce: u64, pub deposit: u64 }
#[event]
pub struct ParlayCreated { pub parlay: Pubkey, pub owner: Pubkey, pub legs: u8, pub stake: u64, pub payout: u64 }
#[event]
pub struct Redeemed { pub market: Pubkey, pub owner: Pubkey, pub yes: u64, pub no: u64, pub payout: u64, pub outcome_yes: bool, pub voided: bool }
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
    #[msg("Sealed bet already revealed")] AlreadyRevealed,
    #[msg("Reveal does not match the commitment")] BadReveal,
    #[msg("Sealed bet can only be refunded after expiry and if never revealed")] RefundNotYet,
}

#[cfg(test)]
mod sealed_tests {
    use super::*;

    fn owner() -> Pubkey {
        Pubkey::new_from_array([7u8; 32])
    }

    #[test]
    fn correct_salt_verifies() {
        let salt = [9u8; 32];
        let h = sealed_commit_hash(true, 5_000_000, 100, &salt, &owner());
        assert!(verify_commit(&h, true, 5_000_000, 100, &salt, &owner()));
    }

    #[test]
    fn wrong_salt_fails() {
        let salt = [9u8; 32];
        let h = sealed_commit_hash(true, 5_000_000, 100, &salt, &owner());
        let bad = [8u8; 32];
        assert!(!verify_commit(&h, true, 5_000_000, 100, &bad, &owner()));
    }

    #[test]
    fn wrong_amount_side_or_min_shares_fails() {
        let salt = [9u8; 32];
        let h = sealed_commit_hash(true, 5_000_000, 100, &salt, &owner());
        assert!(!verify_commit(&h, true, 5_000_001, 100, &salt, &owner()));
        assert!(!verify_commit(&h, false, 5_000_000, 100, &salt, &owner()));
        assert!(!verify_commit(&h, true, 5_000_000, 101, &salt, &owner()));
    }

    #[test]
    fn commitment_binds_owner() {
        // a front-runner who copies the commitment cannot reveal it as their own
        let salt = [9u8; 32];
        let h = sealed_commit_hash(true, 5_000_000, 100, &salt, &owner());
        let other = Pubkey::new_from_array([1u8; 32]);
        assert!(!verify_commit(&h, true, 5_000_000, 100, &salt, &other));
    }

    #[test]
    fn refund_only_after_expiry_and_never_revealed() {
        let expiry = 1_000;
        assert!(!sealed_refund_allowed(999, expiry, false), "before expiry the reveal window is open");
        assert!(sealed_refund_allowed(1_000, expiry, false));
        assert!(sealed_refund_allowed(5_000, expiry, false));
        assert!(!sealed_refund_allowed(5_000, expiry, true), "revealed bets cannot be refunded");
    }

    #[test]
    fn reveal_closed_at_expiry_or_after_print() {
        let expiry = 1_000;
        assert!(sealed_reveal_allowed(false, 999, expiry, 3, 5));
        assert!(!sealed_reveal_allowed(false, 1_000, expiry, 3, 5), "reveal window closes at expiry");
        assert!(!sealed_reveal_allowed(false, 500, expiry, 5, 5), "print reached: outcome known");
        assert!(!sealed_reveal_allowed(true, 500, expiry, 3, 5), "resolved market");
    }

    #[test]
    fn sealed_escrow_is_not_free_collateral() {
        assert_eq!(free_vault(10_000_000, 4_000_000), 6_000_000);
        assert_eq!(free_vault(1_000, 4_000_000), 0);
    }
}

#[cfg(test)]
mod void_tests {
    use super::*;

    const TARGET: u64 = 10;
    const EXPIRY: i64 = 1_000_000;

    #[test]
    fn paused_round_is_not_lost() {
        // feed reached the target round, the value is absent from history, but the feed is paused
        let now = EXPIRY + 5 * 86_400;
        assert!(!is_lost(TARGET, TARGET, true, false, now, EXPIRY));
        assert!(!is_voidable(TARGET, TARGET, true, false, now, EXPIRY), "paused print must not void");
        assert!(!is_voidable(TARGET + 3, TARGET, true, false, now, EXPIRY), "paused, past target, must not void");
    }

    #[test]
    fn paused_round_stays_unvoidable_even_long_after_expiry() {
        let now = EXPIRY + VOID_GRACE_SECS * 10;
        assert!(!is_voidable(TARGET, TARGET, true, false, now, EXPIRY));
    }

    #[test]
    fn genuinely_missing_print_after_expiry_is_voidable() {
        let now = EXPIRY;
        assert!(is_lost(TARGET, TARGET, false, false, now, EXPIRY));
        assert!(is_voidable(TARGET, TARGET, false, false, now, EXPIRY));
        assert!(is_voidable(TARGET + 1, TARGET, false, false, now + 1, EXPIRY));
    }

    #[test]
    fn missing_print_before_expiry_is_not_voidable() {
        assert!(!is_voidable(TARGET, TARGET, false, false, EXPIRY - 1, EXPIRY));
    }

    #[test]
    fn present_value_is_not_lost() {
        assert!(!is_lost(TARGET, TARGET, false, true, EXPIRY, EXPIRY));
    }

    #[test]
    fn round_below_target_is_not_lost() {
        assert!(!is_lost(TARGET - 1, TARGET, false, false, EXPIRY, EXPIRY));
    }

    #[test]
    fn stalled_feed_voidable_only_after_grace() {
        // feed round below target: stalled. Not voidable until expiry + grace.
        let grace_end = EXPIRY + VOID_GRACE_SECS;
        assert!(!is_voidable(TARGET - 2, TARGET, false, false, grace_end - 1, EXPIRY));
        assert!(is_voidable(TARGET - 2, TARGET, false, false, grace_end, EXPIRY));
    }
}

#[cfg(test)]
mod ref_tests {
    use super::*;

    const T0: i64 = 1_700_000_000;

    #[test]
    fn no_update_before_interval() {
        let (p, ts) = next_ref(0.40, T0, 0.90, T0 + REF_INTERVAL_SECS - 1);
        assert_eq!((p, ts), (0.40, T0), "a push held < interval must not reach the reference");
    }

    #[test]
    fn update_at_exact_interval_takes_pre_trade_price() {
        let (p, ts) = next_ref(0.40, T0, 0.90, T0 + REF_INTERVAL_SECS);
        assert_eq!((p, ts), (0.90, T0 + REF_INTERVAL_SECS));
    }

    #[test]
    fn update_after_interval_takes_pre_trade_price() {
        let now = T0 + 5 * REF_INTERVAL_SECS;
        assert_eq!(next_ref(0.40, T0, 0.55, now), (0.55, now));
    }

    #[test]
    fn repeated_trades_inside_interval_keep_snapshot() {
        // first trade inside the interval leaves ref untouched; the snapshot is only refreshed later
        let (p1, t1) = next_ref(0.40, T0, 0.70, T0 + 60);
        let (p2, t2) = next_ref(p1, t1, 0.85, T0 + 120);
        assert_eq!((p2, t2), (0.40, T0));
    }

    #[test]
    fn push_is_captured_only_by_next_snapshot_after_interval() {
        // attacker pushes at T0+10 (pre-trade of that trade is honest, 0.40)
        let (p1, t1) = next_ref(0.40, T0, 0.40, T0 + 10);
        // the pushed state is seen by the next trade only once an interval has passed
        let (p2, t2) = next_ref(p1, t1, 0.92, T0 + 10 + REF_INTERVAL_SECS);
        assert_eq!((p2, t2), (0.92, T0 + 10 + REF_INTERVAL_SECS));
    }

    #[test]
    fn reveal_floor_blocks_front_run_but_not_fair_fill() {
        let (l, left, amt) = (1_000.0, 20 * 86_400, 50_000_000u64);
        let le = pmamm::leff(l, left);
        let floor = fair_reveal_floor(0.40, l, left, true, amt);
        let c = (amt - amt * TRADE_FEE_BPS / 10_000) as f64 / USDC;
        // unpushed pool at the reference price: the fill clears the floor
        let (d, _) = pmamm::seed(0.40, le);
        assert!((pmamm::buy_yes(d, le, c).1 * USDC) as u64 >= floor);
        // pool front-run up to 0.60: the fill is refused
        let (d, _) = pmamm::seed(0.60, le);
        assert!(((pmamm::buy_yes(d, le, c).1 * USDC) as u64) < floor);
    }

    #[test]
    fn leg_pricing_takes_less_favourable_of_ref_and_live() {
        // push unwound: ref stale at 0.10, live back at 0.40 -> YES priced at 0.40, not 0.10
        assert_eq!(leg_pick_prob_safe(0.10, 0.40, true), 0.40);
        // live pushed, ref fair: NO priced at 1-0.40 = 0.60, not 1-0.95
        assert!((leg_pick_prob_safe(0.40, 0.95, false) - 0.60).abs() < 1e-12);
    }

    #[test]
    fn leg_pricing_uses_reference_not_live_price() {
        // live price has been pushed to 0.95, reference still 0.40
        let ref_p = 0.40;
        assert!((leg_pick_prob(ref_p, true) - 0.40).abs() < 1e-12);
        assert!((leg_pick_prob(ref_p, false) - 0.60).abs() < 1e-12);
    }

    #[test]
    fn opening_reference_matches_seeded_price() {
        let le = pmamm::leff(1_000.0, 30 * 86_400);
        let (d0, _) = pmamm::seed(0.30, le);
        let p = pmamm::price_yes(d0, le);
        assert!((p - 0.30).abs() < 1e-6, "opening ref_p should equal the seeded p0, got {p}");
    }
}
