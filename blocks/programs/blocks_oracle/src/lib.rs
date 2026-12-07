//! blocks_oracle: "Council of Appraisers".
//! k-of-n council members commit hash(value‖yield‖salt‖member), then reveal.
//! Members stake tokens into a council vault; each submission carries a weight
//! (stake × reputation / 1000). finalize() takes the weighted median of revealed values,
//! requires both the count quorum (k-of-n) and the weight quorum, applies a max-move guard,
//! and stores the sha256 of the public source file, so anyone can re-check the value.
//! Outliers and no-shows can be slashed by the admin. Index methodology changes are timelocked.
//!
//! Trust statement (what the admin can and cannot do):
//! - The admin CANNOT write a feed value or yield. Values change only through a council round
//!   (`finalize`), and only the weighted median of revealed values is stored. The only write
//!   that is not a council round is `init_feed`, which sets the starting value once, at round 0,
//!   and emits `FeedInitialised`.
//! - A feed that a round pauses (move larger than `max_move_bps` from the last trusted value)
//!   resumes in one of two ways: (1) a later council round whose value is within the bound of
//!   the last trusted value, which clears the pause and emits `FeedResumed`; or (2) `admin_resume`,
//!   which keeps the value unchanged, is refused until the feed has been paused for at least
//!   24 hours, and emits the loud `AdminResumed` event.
//! - The admin can still change parameters (`set_config`, `set_members`), abort a stuck round,
//!   slash members for outliers or no-shows, and propose or cancel methodology changes (7-day timelock).
//!   Method changes do not alter values directly; they only change the recorded method hash.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use solana_sha256_hasher::hashv;

declare_id!("EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ");

pub const COUNCIL_SEED: &[u8] = b"council";
pub const FEED_SEED: &[u8] = b"feed";
pub const SUB_SEED: &[u8] = b"sub";
pub const MEMBER_SEED: &[u8] = b"member";
pub const VAULT_SEED: &[u8] = b"vault";
pub const METHOD_SEED: &[u8] = b"method";
pub const MAX_MEMBERS: usize = 5;
/// Fixed-point scale for index values (1.0 = 1_000_000).
pub const SCALE: u64 = 1_000_000;
pub const HIST: usize = 16;

/// Reputation base: 1000 = 1.0. Also the cap for recovery.
pub const REP_BASE: u32 = 1000;
pub const REP_RECOVERY: u32 = 10;
pub const REP_OUTLIER_PENALTY: u32 = 200;
pub const REP_NOSHOW_PENALTY: u32 = 100;
pub const UNSTAKE_COOLDOWN_SECS: i64 = 7 * 24 * 60 * 60;
pub const METHOD_DELAY_SECS: i64 = 7 * 24 * 60 * 60;
pub const BPS_DENOM: u128 = 10_000;
/// A paused feed may be resumed by the admin only after it has been paused this long.
pub const ADMIN_RESUME_MIN_PAUSE_SECS: i64 = 24 * 60 * 60;

#[program]
pub mod blocks_oracle {
    use super::*;

    pub fn init_council(ctx: Context<InitCouncil>, members: Vec<Pubkey>, threshold: u8) -> Result<()> {
        require!(!members.is_empty() && members.len() <= MAX_MEMBERS, OracleError::BadCouncil);
        require!(threshold as usize >= 1 && threshold as usize <= members.len(), OracleError::BadCouncil);
        let c = &mut ctx.accounts.council;
        c.admin = ctx.accounts.admin.key();
        c.members = [Pubkey::default(); MAX_MEMBERS];
        for (i, m) in members.iter().enumerate() {
            c.members[i] = *m;
        }
        c.n = members.len() as u8;
        c.threshold = threshold;
        c.bump = ctx.bumps.council;
        c.stake_mint = ctx.accounts.stake_mint.key();
        c.outlier_bps = 1000;
        c.slash_bps = 1000;
        c.min_stake = 1;
        c.min_weight = 1;
        c.insurance = 0;
        Ok(())
    }

    /// Hand the council admin to a new key, normally a Squads v4 vault PDA (it signs via vault-transaction
    /// execute). One step: `keepers/src/handover.ts` verifies the target is a live Squads vault first.
    pub fn set_admin(ctx: Context<SetMembers>, new_admin: Pubkey) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        require!(new_admin != Pubkey::default(), OracleError::BadConfig);
        ctx.accounts.council.admin = new_admin;
        Ok(())
    }

    /// Admin sets the reputation/stake parameters.
    pub fn set_config(ctx: Context<SetMembers>, outlier_bps: u16, slash_bps: u16, min_stake: u64, min_weight: u64) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        require!(outlier_bps as u128 <= BPS_DENOM && slash_bps as u128 <= BPS_DENOM, OracleError::BadConfig);
        require!(min_stake >= 1 && min_weight >= 1, OracleError::BadConfig);
        let c = &mut ctx.accounts.council;
        c.outlier_bps = outlier_bps;
        c.slash_bps = slash_bps;
        c.min_stake = min_stake;
        c.min_weight = min_weight;
        Ok(())
    }

    pub fn init_feed(
        ctx: Context<InitFeed>,
        id: [u8; 16],
        initial_value: u64,
        initial_yield_bps: u32,
        max_move_bps: u16,
        max_age_secs: i64,
        method_hash: [u8; 32],
    ) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        let f = &mut ctx.accounts.feed;
        f.id = id;
        f.council = ctx.accounts.council.key();
        f.value = initial_value;
        f.yield_bps = initial_yield_bps;
        f.as_of = Clock::get()?.unix_timestamp;
        f.round = 0;
        f.source_sha = [0u8; 32];
        f.max_move_bps = max_move_bps;
        f.max_age_secs = max_age_secs;
        f.paused = false;
        f.paused_at = 0;
        f.bump = ctx.bumps.feed;
        f.history = [HistEntry::default(); HIST];
        f.commits = 0;
        f.reveals = 0;
        f.method_hash = method_hash;
        // The only admin write of a value: the starting value of a brand-new feed (round 0).
        require!(value_write_allowed(ctx.accounts.feed.round), OracleError::ValueLocked);
        emit!(FeedInitialised { feed: ctx.accounts.feed.key(), initial_value, yield_bps: initial_yield_bps });
        Ok(())
    }

    /// A council member registers its Member account (inactive until it stakes `min_stake`).
    pub fn register_member(ctx: Context<RegisterMember>) -> Result<()> {
        require!(ctx.accounts.council.is_member(&ctx.accounts.member.key()), OracleError::NotMember);
        let m = &mut ctx.accounts.member_state;
        m.council = ctx.accounts.council.key();
        m.member = ctx.accounts.member.key();
        m.stake = 0;
        m.pending_unstake = 0;
        m.unstake_ts = 0;
        m.reputation = REP_BASE;
        m.active = false;
        m.bump = ctx.bumps.member_state;
        Ok(())
    }

    /// Deposit `amount` stake tokens into the council vault.
    pub fn stake_member(ctx: Context<StakeMember>, amount: u64) -> Result<()> {
        require!(amount > 0, OracleError::BadAmount);
        token::transfer(
            CpiContext::new(ctx.accounts.token_program.key(), Transfer {
                from: ctx.accounts.member_token.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.member.to_account_info(),
            }),
            amount,
        )?;
        let council = &ctx.accounts.council;
        let m = &mut ctx.accounts.member_state;
        m.stake = m.stake.checked_add(amount).ok_or(OracleError::MathOverflow)?;
        m.active = m.stake >= council.min_stake;
        Ok(())
    }

    /// Start the 7-day cooldown on `amount` of stake. The stake leaves the weight immediately.
    pub fn request_unstake(ctx: Context<MemberState>, amount: u64) -> Result<()> {
        let council = &ctx.accounts.council;
        let m = &mut ctx.accounts.member_state;
        require!(amount > 0 && amount <= m.stake, OracleError::BadAmount);
        require!(m.pending_unstake == 0, OracleError::UnstakePending);
        m.stake -= amount;
        m.pending_unstake = amount;
        m.unstake_ts = Clock::get()?.unix_timestamp.checked_add(UNSTAKE_COOLDOWN_SECS).ok_or(OracleError::MathOverflow)?;
        m.active = m.stake >= council.min_stake;
        Ok(())
    }

    /// Withdraw the pending unstake after the cooldown.
    pub fn unstake(ctx: Context<UnstakeMember>) -> Result<()> {
        let amount = ctx.accounts.member_state.pending_unstake;
        require!(amount > 0, OracleError::NothingToUnstake);
        require!(Clock::get()?.unix_timestamp >= ctx.accounts.member_state.unstake_ts, OracleError::CooldownActive);
        let seeds: &[&[u8]] = &[COUNCIL_SEED, &[ctx.accounts.council.bump]];
        token::transfer(
            CpiContext::new_with_signer(ctx.accounts.token_program.key(), Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.member_token.to_account_info(),
                authority: ctx.accounts.council.to_account_info(),
            }, &[seeds]),
            amount,
        )?;
        ctx.accounts.member_state.pending_unstake = 0;
        Ok(())
    }

    /// Phase 1 of a round: post hash(value ‖ yield ‖ salt ‖ member).
    pub fn commit(ctx: Context<Commit>, round: u64, commitment: [u8; 32]) -> Result<()> {
        let feed = &mut ctx.accounts.feed;
        require!(round == feed.round + 1, OracleError::WrongRound);
        require!(ctx.accounts.council.is_member(&ctx.accounts.member.key()), OracleError::NotMember);
        // O1: commits close as soon as anyone reveals, so nobody can copy revealed values.
        require!(feed.reveals == 0, OracleError::CommitClosed);
        let ms = &ctx.accounts.member_state;
        require!(ms.active && ms.stake >= ctx.accounts.council.min_stake, OracleError::NotStaked);
        let weight = vote_weight(ms.stake, ms.reputation).ok_or(OracleError::MathOverflow)?;
        feed.commits += 1;
        let feed_key = feed.key();
        let s = &mut ctx.accounts.submission;
        s.feed = feed_key;
        s.round = round;
        s.member = ctx.accounts.member.key();
        s.commitment = commitment;
        s.revealed = false;
        s.value = 0;
        s.yield_bps = 0;
        s.source_sha = [0u8; 32];
        s.committed_slot = Clock::get()?.slot;
        s.weight = weight;
        s.penalized = false;
        Ok(())
    }

    /// Phase 2: reveal. Must be at least one slot after the commit.
    /// A reveal within `outlier_bps` of the last finalized value restores +10 reputation (capped at 1000).
    pub fn reveal(
        ctx: Context<Reveal>,
        round: u64,
        value: u64,
        yield_bps: u32,
        source_sha: [u8; 32],
        salt: [u8; 32],
    ) -> Result<()> {
        let council_threshold = ctx.accounts.council.threshold;
        let outlier_bps = ctx.accounts.council.outlier_bps;
        let reference = ctx.accounts.feed.value;
        let feed = &mut ctx.accounts.feed;
        require!(feed.round + 1 == round, OracleError::WrongRound);
        // reveals open only once enough members have committed
        require!(feed.commits >= council_threshold, OracleError::NotEnoughCommits);
        feed.reveals += 1;
        let s = &mut ctx.accounts.submission;
        require!(s.round == round, OracleError::WrongRound);
        require!(!s.revealed, OracleError::AlreadyRevealed);
        require!(Clock::get()?.slot > s.committed_slot, OracleError::RevealTooEarly);
        let h = commitment_hash(value, yield_bps, &source_sha, &salt, &ctx.accounts.member.key());
        require!(h == s.commitment, OracleError::BadReveal);
        s.revealed = true;
        s.value = value;
        s.yield_bps = yield_bps;
        s.source_sha = source_sha;
        if !is_outlier(value, reference, outlier_bps) {
            let m = &mut ctx.accounts.member_state;
            m.reputation = recover_reputation(m.reputation);
        }
        Ok(())
    }

    /// Anyone can finalize once both quorums hold: `threshold` reveals (count) and
    /// `min_weight` total revealed weight. Pass the round's Submission accounts as remaining_accounts.
    pub fn finalize<'info>(ctx: Context<'info, Finalize<'info>>, round: u64) -> Result<()> {
        let feed_key = ctx.accounts.feed.key();
        let council = &ctx.accounts.council;
        require!(round == ctx.accounts.feed.round + 1, OracleError::WrongRound);

        let mut vals: Vec<(u64, u128)> = Vec::with_capacity(MAX_MEMBERS);
        let mut ylds: Vec<(u64, u128)> = Vec::with_capacity(MAX_MEMBERS);
        let mut seen: Vec<Pubkey> = Vec::with_capacity(MAX_MEMBERS);
        let mut total_weight: u128 = 0;
        let mut sha = [0u8; 32];
        for ai in ctx.remaining_accounts.iter() {
            require_keys_eq!(*ai.owner, crate::ID, OracleError::BadSubmission);
            let data = ai.try_borrow_data()?;
            let s = Submission::try_deserialize(&mut &data[..])?;
            require_keys_eq!(s.feed, feed_key, OracleError::BadSubmission);
            if s.round != round || !s.revealed || !council.is_member(&s.member) || seen.contains(&s.member) {
                continue;
            }
            seen.push(s.member);
            vals.push((s.value, s.weight));
            ylds.push((s.yield_bps as u64, s.weight));
            total_weight = total_weight.checked_add(s.weight).ok_or(OracleError::MathOverflow)?;
            sha = s.source_sha;
        }
        require!(vals.len() >= council.threshold as usize, OracleError::NotEnoughReveals);
        require!(total_weight >= council.min_weight as u128, OracleError::QuorumNotMet);

        let new_value = weighted_median(&mut vals).ok_or(OracleError::QuorumNotMet)?;
        let new_yield = weighted_median(&mut ylds).ok_or(OracleError::QuorumNotMet)? as u32;

        let now = Clock::get()?.unix_timestamp;
        let f = &mut ctx.accounts.feed;
        // The bound is measured against the last trusted value (f.value), which a pause never changes.
        let old = f.value.max(1);
        let diff = if new_value > old { new_value - old } else { old - new_value };
        let move_bps = (diff as u128 * 10_000 / old as u128) as u64;
        let within = move_bps <= f.max_move_bps as u64;
        let was_paused = f.paused;
        let (paused, paused_at) = next_pause_state(f.paused, f.paused_at, now, within);
        f.round = round;
        f.commits = 0;
        f.reveals = 0;
        f.paused = paused;
        f.paused_at = paused_at;
        if !within {
            // Too big a jump: freeze the feed, so markets go reduce-only. Value is not stored.
            emit!(FeedPaused { feed: feed_key, round, attempted: new_value, move_bps });
            return Ok(());
        }
        f.value = new_value;
        f.yield_bps = new_yield;
        f.source_sha = sha;
        f.push_history(round, new_value);
        f.as_of = now;
        if was_paused {
            emit!(FeedResumed { feed: feed_key, round, value: new_value });
        }
        emit!(FeedUpdated { feed: feed_key, round, value: new_value, yield_bps: new_yield });
        Ok(())
    }

    /// A council member reclaims the rent of its submission once that round is finalized.
    /// Without this, every round leaves 3 accounts behind (≈ 1 SOL per round across 210 feeds).
    pub fn close_submission(ctx: Context<CloseSubmission>) -> Result<()> {
        require!(ctx.accounts.feed.round >= ctx.accounts.submission.round, OracleError::WrongRound);
        Ok(())
    }

    /// Admin recovery: abandon round `round` when it cannot complete (e.g. a publisher crashed after
    /// committing and lost its salts). Closes that round's submissions (passed as remaining accounts,
    /// writable), refunds their rent to the admin and resets the counters so the round can be re-committed.
    pub fn abort_round<'info>(ctx: Context<'info, AbortRound<'info>>, round: u64) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        require!(round == ctx.accounts.feed.round + 1, OracleError::WrongRound);
        let feed_key = ctx.accounts.feed.key();
        let admin_ai = ctx.accounts.admin.to_account_info();
        let mut closed = 0u8;
        for ai in ctx.remaining_accounts.iter() {
            require_keys_eq!(*ai.owner, crate::ID, OracleError::BadSubmission);
            {
                let data = ai.try_borrow_data()?;
                let s = Submission::try_deserialize(&mut &data[..])?;
                require_keys_eq!(s.feed, feed_key, OracleError::BadSubmission);
                require!(s.round == round, OracleError::WrongRound);
            }
            let lamports = ai.lamports();
            **admin_ai.try_borrow_mut_lamports()? += lamports;
            **ai.try_borrow_mut_lamports()? = 0;
            ai.assign(&anchor_lang::system_program::ID);
            ai.resize(0)?;
            closed += 1;
        }
        let f = &mut ctx.accounts.feed;
        f.commits = 0;
        f.reveals = 0;
        emit!(RoundAborted { feed: feed_key, round, closed });
        Ok(())
    }

    /// Admin replaces the council (lost or rotated member keys). Rounds already committed by old
    /// members can be cleared with abort_round.
    pub fn set_members(ctx: Context<SetMembers>, members: Vec<Pubkey>, threshold: u8) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        require!(!members.is_empty() && members.len() <= MAX_MEMBERS, OracleError::BadCouncil);
        require!(threshold as usize >= 1 && threshold as usize <= members.len(), OracleError::BadCouncil);
        let c = &mut ctx.accounts.council;
        c.members = [Pubkey::default(); MAX_MEMBERS];
        for (i, m) in members.iter().enumerate() {
            c.members[i] = *m;
        }
        c.n = members.len() as u8;
        c.threshold = threshold;
        Ok(())
    }

    /// Admin slashes a member for round `round`, only when that round is finalized and:
    /// - outlier: the member revealed a value further than `outlier_bps` from the finalized median
    ///   (stake slashed by `slash_bps` into the insurance balance, reputation −200 floor 0), or
    /// - no-show: the member committed but never revealed (reputation −100, no stake slash).
    /// Each submission can be penalized once. Must run before close_submission.
    pub fn slash_member(ctx: Context<SlashMember>, member: Pubkey, round: u64) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        let feed = &ctx.accounts.feed;
        require!(round <= feed.round, OracleError::RoundNotFinal);
        let outlier_bps = ctx.accounts.council.outlier_bps;
        let slash_bps = ctx.accounts.council.slash_bps;
        let feed_key = feed.key();
        let sub = &mut ctx.accounts.submission;
        require!(!sub.penalized, OracleError::AlreadySlashed);
        require!(sub.round == round && sub.member == member, OracleError::BadSubmission);
        let ms = &mut ctx.accounts.member_state;
        let council = &mut ctx.accounts.council;
        let (kind, slashed) = if sub.revealed {
            let median = feed.value_at(round).ok_or(OracleError::RoundNotInHistory)?;
            require!(is_outlier(sub.value, median, outlier_bps), OracleError::NotOutlier);
            let (from_stake, from_pending) = slash_amounts(ms.stake, ms.pending_unstake, slash_bps).ok_or(OracleError::MathOverflow)?;
            ms.stake = ms.stake.checked_sub(from_stake).ok_or(OracleError::MathOverflow)?;
            ms.pending_unstake = ms.pending_unstake.checked_sub(from_pending).ok_or(OracleError::MathOverflow)?;
            let total = from_stake.checked_add(from_pending).ok_or(OracleError::MathOverflow)?;
            council.insurance = council.insurance.checked_add(total).ok_or(OracleError::MathOverflow)?;
            ms.reputation = apply_penalty(ms.reputation, REP_OUTLIER_PENALTY);
            (SlashKind::Outlier, total)
        } else {
            ms.reputation = apply_penalty(ms.reputation, REP_NOSHOW_PENALTY);
            (SlashKind::NoShow, 0)
        };
        ms.active = ms.stake >= council.min_stake;
        sub.penalized = true;
        emit!(SlashEvent { feed: feed_key, member, round, kind, slashed, reputation: ms.reputation });
        Ok(())
    }

    /// Admin proposes a new methodology hash for `feed`. Takes effect no earlier than now + 7 days.
    pub fn propose_method(ctx: Context<ProposeMethod>, new_method_hash: [u8; 32], effective_ts: i64) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        let now = Clock::get()?.unix_timestamp;
        check_propose_eta(now, effective_ts)?;
        let mc = &mut ctx.accounts.method_change;
        require!(!mc.pending, OracleError::MethodPending);
        mc.feed = ctx.accounts.feed.key();
        mc.new_method_hash = new_method_hash;
        mc.effective_ts = effective_ts;
        mc.pending = true;
        mc.bump = ctx.bumps.method_change;
        emit!(MethodProposed { feed: mc.feed, new_method_hash, effective_ts });
        Ok(())
    }

    /// Admin applies a proposed methodology hash once `effective_ts` has passed.
    pub fn execute_method(ctx: Context<MethodAction>) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        let now = Clock::get()?.unix_timestamp;
        let mc = &mut ctx.accounts.method_change;
        check_execute(mc.pending, now, mc.effective_ts)?;
        mc.pending = false;
        let f = &mut ctx.accounts.feed;
        f.method_hash = mc.new_method_hash;
        emit!(MethodExecuted { feed: mc.feed, new_method_hash: mc.new_method_hash });
        Ok(())
    }

    /// Admin cancels a pending method change before it becomes effective.
    pub fn cancel_method(ctx: Context<MethodCancel>) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        let now = Clock::get()?.unix_timestamp;
        let mc = &mut ctx.accounts.method_change;
        check_cancel(mc.pending, now, mc.effective_ts)?;
        mc.pending = false;
        emit!(MethodCancelled { feed: mc.feed });
        Ok(())
    }

    /// Admin resumes a paused feed WITHOUT changing its value or yield. Refused unless the feed is
    /// paused and has been paused for at least 24 hours. Use a council round to get a new value.
    pub fn admin_resume(ctx: Context<AdminFeed>) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        let now = Clock::get()?.unix_timestamp;
        let feed_key = ctx.accounts.feed.key();
        let f = &mut ctx.accounts.feed;
        check_admin_resume(f.paused, f.paused_at, now)?;
        let paused_secs = now - f.paused_at;
        f.paused = false;
        f.paused_at = 0;
        emit!(AdminResumed { feed: feed_key, round: f.round, value: f.value, paused_secs });
        Ok(())
    }
}

// ---------------- pure rules (unit-tested) ----------------

pub fn commitment_hash(value: u64, yield_bps: u32, source_sha: &[u8; 32], salt: &[u8; 32], member: &Pubkey) -> [u8; 32] {
    hashv(&[&value.to_le_bytes()[..], &yield_bps.to_le_bytes()[..], &source_sha[..], &salt[..], member.as_ref()]).to_bytes()
}

/// Weight of a submission: stake × reputation / 1000.
pub fn vote_weight(stake: u64, reputation: u32) -> Option<u128> {
    (stake as u128).checked_mul(reputation as u128)?.checked_div(REP_BASE as u128)
}

/// Weighted median. Returns the value where cumulative weight first passes half of the total;
/// if the cumulative weight lands exactly on half, averages it with the next value.
/// Sorts `items` by value. None when there is no weight at all.
pub fn weighted_median(items: &mut [(u64, u128)]) -> Option<u64> {
    items.sort_unstable_by_key(|(v, _)| *v);
    let mut total: u128 = 0;
    for (_, w) in items.iter() {
        total = total.checked_add(*w)?;
    }
    if total == 0 {
        return None;
    }
    let mut cum: u128 = 0;
    for i in 0..items.len() {
        cum = cum.checked_add(items[i].1)?;
        let twice = cum.checked_mul(2)?;
        if twice > total {
            return Some(items[i].0);
        }
        if twice == total {
            return Some(match items.get(i + 1) {
                Some((next, _)) => ((items[i].0 as u128 + *next as u128) / 2) as u64,
                None => items[i].0,
            });
        }
    }
    None
}

/// Both quorums: count of reveals ≥ threshold AND total revealed weight ≥ min_weight.
pub fn quorum_ok(count: usize, threshold: u8, weight: u128, min_weight: u64) -> bool {
    count >= threshold as usize && weight >= min_weight as u128
}

/// True when `value` is more than `outlier_bps` away from `reference` (|v − r| > bps × r / 10000).
pub fn is_outlier(value: u64, reference: u64, outlier_bps: u16) -> bool {
    let diff = (if value > reference { value - reference } else { reference - value }) as u128;
    diff * BPS_DENOM > reference as u128 * outlier_bps as u128
}

/// Splits a slash of `slash_bps` of (stake + pending) into the part taken from stake and the rest from pending.
pub fn slash_amounts(stake: u64, pending: u64, slash_bps: u16) -> Option<(u64, u64)> {
    let total = ((stake as u128).checked_add(pending as u128)?)
        .checked_mul(slash_bps as u128)?
        .checked_div(BPS_DENOM)?;
    let from_stake = total.min(stake as u128);
    let from_pending = total - from_stake;
    Some((u64::try_from(from_stake).ok()?, u64::try_from(from_pending).ok()?))
}

/// Only a brand-new feed (round 0) may have its value written by the admin, once, at init.
pub fn value_write_allowed(round: u64) -> bool {
    round == 0
}

/// Pause state after a council round. An in-bound value clears the pause; an out-of-bound value
/// pauses the feed, keeping the time of the first pause (repeat out-of-bound rounds do not reset it).
pub fn next_pause_state(was_paused: bool, paused_at: i64, now: i64, within_bound: bool) -> (bool, i64) {
    if within_bound {
        (false, 0)
    } else if was_paused {
        (true, paused_at)
    } else {
        (true, now)
    }
}

/// Admin resume rule: the feed must be paused, with a known pause time, paused for at least 24 hours.
pub fn check_admin_resume(paused: bool, paused_at: i64, now: i64) -> Result<()> {
    require!(paused, OracleError::FeedNotPaused);
    // paused_at == 0 means the pause time is unknown (e.g. a feed paused before this rule existed).
    require!(paused_at > 0, OracleError::PauseTimeUnknown);
    let elapsed = now.checked_sub(paused_at).ok_or(OracleError::MathOverflow)?;
    require!(elapsed >= ADMIN_RESUME_MIN_PAUSE_SECS, OracleError::ResumeTooEarly);
    Ok(())
}

pub fn apply_penalty(reputation: u32, penalty: u32) -> u32 {
    reputation.saturating_sub(penalty)
}

pub fn recover_reputation(reputation: u32) -> u32 {
    reputation.saturating_add(REP_RECOVERY).min(REP_BASE)
}

/// effective_ts must be at least now + 7 days.
pub fn check_propose_eta(now: i64, effective_ts: i64) -> Result<()> {
    let earliest = now.checked_add(METHOD_DELAY_SECS).ok_or(OracleError::MathOverflow)?;
    require!(effective_ts >= earliest, OracleError::TimelockTooShort);
    Ok(())
}

pub fn check_execute(pending: bool, now: i64, effective_ts: i64) -> Result<()> {
    require!(pending, OracleError::NoPendingMethod);
    require!(now >= effective_ts, OracleError::TimelockActive);
    Ok(())
}

pub fn check_cancel(pending: bool, now: i64, effective_ts: i64) -> Result<()> {
    require!(pending, OracleError::NoPendingMethod);
    require!(now < effective_ts, OracleError::TimelockElapsed);
    Ok(())
}

// ---------------- accounts ----------------

#[account]
#[derive(InitSpace)]
pub struct Council {
    pub admin: Pubkey,
    pub members: [Pubkey; MAX_MEMBERS],
    pub n: u8,
    pub threshold: u8,
    pub bump: u8,
    /// SPL mint staked by members; the vault is the PDA token account [VAULT_SEED].
    pub stake_mint: Pubkey,
    /// Deviation from the finalized median beyond which a revealed value is an outlier.
    pub outlier_bps: u16,
    /// Fraction of a member's stake slashed for an outlier reveal.
    pub slash_bps: u16,
    /// Minimum stake for a member to be active (able to commit).
    pub min_stake: u64,
    /// Minimum total revealed weight (sum of stake × reputation / 1000) required to finalize.
    pub min_weight: u64,
    /// Accumulated slashed tokens (held in the vault).
    pub insurance: u64,
}
impl Council {
    pub fn is_member(&self, k: &Pubkey) -> bool {
        self.members[..self.n as usize].contains(k)
    }
}

#[account]
#[derive(InitSpace)]
pub struct Feed {
    pub id: [u8; 16],
    pub council: Pubkey,
    /// index value × 1e6
    pub value: u64,
    /// gross rental yield in basis points (rent×12 ÷ value)
    pub yield_bps: u32,
    pub as_of: i64,
    pub round: u64,
    /// sha256 of the public source file the value was computed from
    pub source_sha: [u8; 32],
    pub max_move_bps: u16,
    pub max_age_secs: i64,
    pub paused: bool,
    pub bump: u8,
    pub commits: u8,
    pub reveals: u8,
    /// O2: last HIST finalized (round, value) so late resolutions use the right month.
    pub history: [HistEntry; HIST],
    /// Hash of the published methodology document. Changed only by execute_method.
    pub method_hash: [u8; 32],
    /// Unix time the current pause started (0 when not paused). Used by admin_resume.
    pub paused_at: i64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct HistEntry {
    pub round: u64,
    pub value: u64,
}

impl Feed {
    pub fn push_history(&mut self, round: u64, value: u64) {
        let i = (round as usize) % HIST;
        self.history[i] = HistEntry { round, value };
    }
    /// Value finalized at `round`, if still in the ring buffer.
    pub fn value_at(&self, round: u64) -> Option<u64> {
        let e = self.history[(round as usize) % HIST];
        if e.round == round && round != 0 { Some(e.value) } else { None }
    }
    pub fn is_usable(&self, now: i64) -> bool {
        !self.paused && now - self.as_of <= self.max_age_secs
    }
}

#[account]
#[derive(InitSpace)]
pub struct Submission {
    pub feed: Pubkey,
    pub round: u64,
    pub member: Pubkey,
    pub commitment: [u8; 32],
    pub revealed: bool,
    pub value: u64,
    pub yield_bps: u32,
    pub source_sha: [u8; 32],
    pub committed_slot: u64,
    /// Weight snapshot taken at commit: stake × reputation / 1000.
    pub weight: u128,
    /// Set once slash_member has been applied to this submission.
    pub penalized: bool,
}

#[account]
#[derive(InitSpace)]
pub struct Member {
    pub council: Pubkey,
    pub member: Pubkey,
    pub stake: u64,
    pub pending_unstake: u64,
    pub unstake_ts: i64,
    /// Base 1000. Penalized by slashing, recovered by in-band reveals, capped at 1000.
    pub reputation: u32,
    /// Eligible to commit (stake >= council.min_stake).
    pub active: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct MethodChange {
    pub feed: Pubkey,
    pub new_method_hash: [u8; 32],
    pub effective_ts: i64,
    pub pending: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum SlashKind {
    Outlier,
    NoShow,
}

#[derive(Accounts)]
pub struct InitCouncil<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Council::INIT_SPACE, seeds = [COUNCIL_SEED], bump)]
    pub council: Account<'info, Council>,
    pub stake_mint: Account<'info, Mint>,
    #[account(
        init, payer = admin, seeds = [VAULT_SEED], bump,
        token::mint = stake_mint, token::authority = council
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetMembers<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
}

#[derive(Accounts)]
#[instruction(id: [u8; 16])]
pub struct InitFeed<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(init, payer = admin, space = 8 + Feed::INIT_SPACE, seeds = [FEED_SEED, id.as_ref()], bump)]
    pub feed: Box<Account<'info, Feed>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RegisterMember<'info> {
    #[account(mut)]
    pub member: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(
        init, payer = member, space = 8 + Member::INIT_SPACE,
        seeds = [MEMBER_SEED, council.key().as_ref(), member.key().as_ref()], bump
    )]
    pub member_state: Account<'info, Member>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct StakeMember<'info> {
    pub member: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(
        mut, seeds = [MEMBER_SEED, council.key().as_ref(), member.key().as_ref()], bump = member_state.bump,
        has_one = member
    )]
    pub member_state: Account<'info, Member>,
    #[account(mut, token::mint = council.stake_mint, token::authority = member)]
    pub member_token: Account<'info, TokenAccount>,
    #[account(mut, seeds = [VAULT_SEED], bump, token::mint = council.stake_mint, token::authority = council)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct MemberState<'info> {
    pub member: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(
        mut, seeds = [MEMBER_SEED, council.key().as_ref(), member.key().as_ref()], bump = member_state.bump,
        has_one = member
    )]
    pub member_state: Account<'info, Member>,
}

#[derive(Accounts)]
pub struct UnstakeMember<'info> {
    pub member: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(
        mut, seeds = [MEMBER_SEED, council.key().as_ref(), member.key().as_ref()], bump = member_state.bump,
        has_one = member
    )]
    pub member_state: Account<'info, Member>,
    #[account(mut, token::mint = council.stake_mint, token::authority = member)]
    pub member_token: Account<'info, TokenAccount>,
    #[account(mut, seeds = [VAULT_SEED], bump, token::mint = council.stake_mint, token::authority = council)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(round: u64)]
pub struct Commit<'info> {
    #[account(mut)]
    pub member: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(mut, has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
    #[account(
        seeds = [MEMBER_SEED, council.key().as_ref(), member.key().as_ref()], bump = member_state.bump,
        has_one = member
    )]
    pub member_state: Account<'info, Member>,
    #[account(
        init, payer = member, space = 8 + Submission::INIT_SPACE,
        seeds = [SUB_SEED, feed.key().as_ref(), &round.to_le_bytes(), member.key().as_ref()], bump
    )]
    pub submission: Account<'info, Submission>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(round: u64)]
pub struct Reveal<'info> {
    pub member: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(mut, has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
    #[account(
        mut,
        seeds = [MEMBER_SEED, council.key().as_ref(), member.key().as_ref()], bump = member_state.bump,
        has_one = member
    )]
    pub member_state: Account<'info, Member>,
    #[account(
        mut,
        seeds = [SUB_SEED, feed.key().as_ref(), &round.to_le_bytes(), member.key().as_ref()], bump,
        constraint = submission.member == member.key() @ OracleError::NotMember
    )]
    pub submission: Account<'info, Submission>,
}

#[derive(Accounts)]
pub struct Finalize<'info> {
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(mut, has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
}

#[derive(Accounts)]
pub struct AbortRound<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(mut, has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
}

#[derive(Accounts)]
#[instruction(member: Pubkey, round: u64)]
pub struct SlashMember<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut, seeds = [MEMBER_SEED, council.key().as_ref(), member.as_ref()], bump = member_state.bump)]
    pub member_state: Account<'info, Member>,
    #[account(
        mut,
        seeds = [SUB_SEED, feed.key().as_ref(), &round.to_le_bytes(), member.as_ref()], bump
    )]
    pub submission: Account<'info, Submission>,
}

#[derive(Accounts)]
pub struct ProposeMethod<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
    #[account(
        init_if_needed, payer = admin, space = 8 + MethodChange::INIT_SPACE,
        seeds = [METHOD_SEED, feed.key().as_ref()], bump
    )]
    pub method_change: Account<'info, MethodChange>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct MethodAction<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(mut, has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut, seeds = [METHOD_SEED, feed.key().as_ref()], bump = method_change.bump)]
    pub method_change: Account<'info, MethodChange>,
}

#[derive(Accounts)]
pub struct MethodCancel<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut, seeds = [METHOD_SEED, feed.key().as_ref()], bump = method_change.bump)]
    pub method_change: Account<'info, MethodChange>,
}

#[derive(Accounts)]
pub struct CloseSubmission<'info> {
    #[account(mut)]
    pub member: Signer<'info>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut, close = member, has_one = feed, has_one = member)]
    pub submission: Account<'info, Submission>,
}

#[derive(Accounts)]
pub struct AdminFeed<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(mut, has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
}

#[event]
pub struct RoundAborted {
    pub feed: Pubkey,
    pub round: u64,
    pub closed: u8,
}

#[event]
pub struct FeedUpdated {
    pub feed: Pubkey,
    pub round: u64,
    pub value: u64,
    pub yield_bps: u32,
}

#[event]
pub struct FeedInitialised {
    pub feed: Pubkey,
    pub initial_value: u64,
    pub yield_bps: u32,
}

#[event]
pub struct FeedPaused {
    pub feed: Pubkey,
    pub round: u64,
    pub attempted: u64,
    pub move_bps: u64,
}

/// A council round within the bound cleared a pause.
#[event]
pub struct FeedResumed {
    pub feed: Pubkey,
    pub round: u64,
    pub value: u64,
}

/// LOUD: the admin resumed a paused feed without a new value. Value is unchanged.
#[event]
pub struct AdminResumed {
    pub feed: Pubkey,
    pub round: u64,
    pub value: u64,
    pub paused_secs: i64,
}

#[event]
pub struct SlashEvent {
    pub feed: Pubkey,
    pub member: Pubkey,
    pub round: u64,
    pub kind: SlashKind,
    /// Tokens moved to the insurance balance (0 for no-show).
    pub slashed: u64,
    pub reputation: u32,
}

#[event]
pub struct MethodProposed {
    pub feed: Pubkey,
    pub new_method_hash: [u8; 32],
    pub effective_ts: i64,
}

#[event]
pub struct MethodExecuted {
    pub feed: Pubkey,
    pub new_method_hash: [u8; 32],
}

#[event]
pub struct MethodCancelled {
    pub feed: Pubkey,
}

#[error_code]
pub enum OracleError {
    #[msg("Council config invalid")]
    BadCouncil,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Signer is not a council member")]
    NotMember,
    #[msg("Wrong round")]
    WrongRound,
    #[msg("Already revealed")]
    AlreadyRevealed,
    #[msg("Reveal must be in a later slot than commit")]
    RevealTooEarly,
    #[msg("Reveal does not match commitment")]
    BadReveal,
    #[msg("Invalid submission account")]
    BadSubmission,
    #[msg("Not enough reveals for threshold")]
    NotEnoughReveals,
    #[msg("Commit phase closed (reveals started)")]
    CommitClosed,
    #[msg("Not enough commits to open reveals")]
    NotEnoughCommits,
    #[msg("Revealed weight below quorum")]
    QuorumNotMet,
    #[msg("Member is not active or below minimum stake")]
    NotStaked,
    #[msg("Invalid amount")]
    BadAmount,
    #[msg("An unstake is already pending")]
    UnstakePending,
    #[msg("Nothing to unstake")]
    NothingToUnstake,
    #[msg("Unstake cooldown still active")]
    CooldownActive,
    #[msg("Invalid config")]
    BadConfig,
    #[msg("Round is not finalized yet")]
    RoundNotFinal,
    #[msg("Round value is not in the history buffer")]
    RoundNotInHistory,
    #[msg("Submission already penalized")]
    AlreadySlashed,
    #[msg("Revealed value is within the outlier band")]
    NotOutlier,
    #[msg("Method change timelock must be at least 7 days")]
    TimelockTooShort,
    #[msg("A method change is already pending")]
    MethodPending,
    #[msg("No pending method change")]
    NoPendingMethod,
    #[msg("Timelock not yet elapsed")]
    TimelockActive,
    #[msg("Method change already effective; cannot cancel")]
    TimelockElapsed,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Feed value cannot be set by the admin after initialisation")]
    ValueLocked,
    #[msg("Feed is not paused")]
    FeedNotPaused,
    #[msg("Pause time unknown; resume needs a council round")]
    PauseTimeUnknown,
    #[msg("Feed must stay paused for 24 hours before admin resume")]
    ResumeTooEarly,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn w(v: u64, w: u128) -> (u64, u128) {
        (v, w)
    }

    #[test]
    fn weighted_median_follows_weight_not_count() {
        // Two light members say 100, one heavy member says 200: the heavy one wins.
        let mut v = vec![w(100, 10), w(100, 10), w(200, 100)];
        assert_eq!(weighted_median(&mut v), Some(200));
        // Equal weights reduce to the ordinary median.
        let mut v = vec![w(300, 1), w(100, 1), w(200, 1)];
        assert_eq!(weighted_median(&mut v), Some(200));
    }

    #[test]
    fn weighted_median_exact_half_averages() {
        let mut v = vec![w(100, 1), w(300, 1)];
        assert_eq!(weighted_median(&mut v), Some(200));
    }

    #[test]
    fn weighted_median_empty_or_zero_weight() {
        assert_eq!(weighted_median(&mut []), None);
        assert_eq!(weighted_median(&mut vec![w(5, 0), w(9, 0)]), None);
    }

    #[test]
    fn vote_weight_math() {
        assert_eq!(vote_weight(1_000, 1000), Some(1_000));
        assert_eq!(vote_weight(1_000, 500), Some(500));
        assert_eq!(vote_weight(0, 1000), Some(0));
    }

    #[test]
    fn quorum_needs_both_count_and_weight() {
        assert!(quorum_ok(3, 3, 100, 100));
        assert!(!quorum_ok(2, 3, 10_000, 1), "count alone is not enough");
        assert!(!quorum_ok(5, 3, 99, 100), "count without weight is not enough");
    }

    #[test]
    fn outlier_band() {
        // 10% band around 1_000_000.
        assert!(!is_outlier(1_100_000, 1_000_000, 1000));
        assert!(is_outlier(1_100_001, 1_000_000, 1000));
        assert!(is_outlier(899_999, 1_000_000, 1000));
        assert!(!is_outlier(900_000, 1_000_000, 1000));
    }

    #[test]
    fn slash_math() {
        // 10% of 1_000 stake, nothing pending.
        assert_eq!(slash_amounts(1_000, 0, 1000), Some((100, 0)));
        // 10% of (100 stake + 1_000 pending): 110 taken, 100 from stake first, 10 from pending.
        assert_eq!(slash_amounts(100, 1_000, 1000), Some((100, 10)));
        assert_eq!(slash_amounts(0, 0, 1000), Some((0, 0)));
        assert_eq!(slash_amounts(u64::MAX, u64::MAX, 10_000), Some((u64::MAX, u64::MAX)));
    }

    #[test]
    fn reputation_penalties_floor_at_zero() {
        assert_eq!(apply_penalty(1000, REP_OUTLIER_PENALTY), 800);
        assert_eq!(apply_penalty(150, REP_OUTLIER_PENALTY), 0);
        assert_eq!(apply_penalty(40, REP_NOSHOW_PENALTY), 0);
    }

    #[test]
    fn reputation_recovery_capped_at_base() {
        assert_eq!(recover_reputation(800), 810);
        assert_eq!(recover_reputation(995), 1000);
        assert_eq!(recover_reputation(1000), 1000);
        let mut r = 0;
        for _ in 0..1_000 {
            r = recover_reputation(r);
        }
        assert_eq!(r, REP_BASE);
    }

    #[test]
    fn timelock_propose_too_early_fails() {
        let now = 1_000_000;
        assert!(check_propose_eta(now, now + METHOD_DELAY_SECS - 1).is_err());
        assert!(check_propose_eta(now, now + METHOD_DELAY_SECS).is_ok());
    }

    #[test]
    fn timelock_execute_before_effective_fails_after_succeeds() {
        let eta = 2_000_000;
        assert!(check_execute(true, eta - 1, eta).is_err());
        assert!(check_execute(true, eta, eta).is_ok());
        assert!(check_execute(true, eta + 10, eta).is_ok());
        assert!(check_execute(false, eta + 10, eta).is_err(), "nothing pending");
    }

    #[test]
    fn timelock_cancel_only_before_effective() {
        let eta = 2_000_000;
        assert!(check_cancel(true, eta - 1, eta).is_ok());
        assert!(check_cancel(true, eta, eta).is_err());
    }

    #[test]
    fn admin_cannot_set_value_after_init() {
        // Only round 0 (a brand-new feed) may carry an admin-written value. Any initialised feed is locked.
        assert!(value_write_allowed(0));
        for round in [1u64, 2, 100, u64::MAX] {
            assert!(!value_write_allowed(round), "round {round} must not accept an admin value");
        }
    }

    #[test]
    fn council_value_within_bound_clears_pause() {
        // Last trusted value 1_000_000, max move 500 bps (5%).
        let old = 1_000_000u64;
        let max_bps = 500u16;
        let within = |new: u64| {
            let diff = if new > old { new - old } else { old - new };
            (diff as u128 * 10_000 / old as u128) as u64 <= max_bps as u64
        };
        // A 3% move is within the bound: a feed paused at t=100 resumes on this round.
        assert!(within(1_030_000));
        assert_eq!(next_pause_state(true, 100, 200, within(1_030_000)), (false, 0));
        // A 9% move is out of bound: the feed stays paused and keeps its original pause time.
        assert!(!within(1_090_000));
        assert_eq!(next_pause_state(true, 100, 200, within(1_090_000)), (true, 100));
        // A first out-of-bound round starts the pause clock now.
        assert_eq!(next_pause_state(false, 0, 200, false), (true, 200));
        // An in-bound round on an unpaused feed changes nothing.
        assert_eq!(next_pause_state(false, 0, 200, true), (false, 0));
    }

    #[test]
    fn admin_resume_refused_before_24h_allowed_after() {
        let paused_at = 1_000_000;
        let day = ADMIN_RESUME_MIN_PAUSE_SECS;
        assert_eq!(day, 86_400);
        assert!(check_admin_resume(true, paused_at, paused_at + day - 1).is_err(), "23h59m59s is too early");
        assert!(check_admin_resume(true, paused_at, paused_at).is_err(), "just paused");
        assert!(check_admin_resume(true, paused_at, paused_at + day).is_ok(), "exactly 24h is enough");
        assert!(check_admin_resume(true, paused_at, paused_at + 10 * day).is_ok());
    }

    #[test]
    fn admin_resume_refused_when_not_paused_or_pause_time_unknown() {
        assert!(check_admin_resume(false, 1_000_000, 1_000_000 + 10 * ADMIN_RESUME_MIN_PAUSE_SECS).is_err());
        // Legacy paused feeds have no recorded pause time; they must be resumed by a council round.
        assert!(check_admin_resume(true, 0, i64::MAX).is_err());
    }
}
