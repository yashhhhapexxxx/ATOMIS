//! blocks_oracle: "Council of Appraisers".
//! k-of-n council members commit hash(value‖yield‖salt‖member), then reveal.
//! finalize() takes the median of revealed values, applies a max-move guard,
//! and stores the sha256 of the public source file, so anyone can re-check the value.
use anchor_lang::prelude::*;
use solana_sha256_hasher::hashv;

declare_id!("EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ");

pub const COUNCIL_SEED: &[u8] = b"council";
pub const FEED_SEED: &[u8] = b"feed";
pub const SUB_SEED: &[u8] = b"sub";
pub const MAX_MEMBERS: usize = 5;
/// Fixed-point scale for index values (1.0 = 1_000_000).
pub const SCALE: u64 = 1_000_000;
pub const HIST: usize = 16;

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
        Ok(())
    }

    pub fn init_feed(
        ctx: Context<InitFeed>,
        id: [u8; 16],
        initial_value: u64,
        initial_yield_bps: u32,
        max_move_bps: u16,
        max_age_secs: i64,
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
        f.bump = ctx.bumps.feed;
        f.history = [HistEntry::default(); HIST];
        f.commits = 0;
        f.reveals = 0;
        Ok(())
    }

    /// Phase 1 of a round: post hash(value ‖ yield ‖ salt ‖ member).
    pub fn commit(ctx: Context<Commit>, round: u64, commitment: [u8; 32]) -> Result<()> {
        let feed = &mut ctx.accounts.feed;
        require!(round == feed.round + 1, OracleError::WrongRound);
        require!(ctx.accounts.council.is_member(&ctx.accounts.member.key()), OracleError::NotMember);
        // O1: commits close as soon as anyone reveals, so nobody can copy revealed values.
        require!(feed.reveals == 0, OracleError::CommitClosed);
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
        Ok(())
    }

    /// Phase 2: reveal. Must be at least one slot after the commit.
    pub fn reveal(
        ctx: Context<Reveal>,
        round: u64,
        value: u64,
        yield_bps: u32,
        source_sha: [u8; 32],
        salt: [u8; 32],
    ) -> Result<()> {
        let council_threshold = ctx.accounts.council.threshold;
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
        Ok(())
    }

    /// Anyone can finalize once `threshold` reveals exist.
    /// Pass the round's Submission accounts as remaining_accounts.
    pub fn finalize<'info>(ctx: Context<'info, Finalize<'info>>, round: u64) -> Result<()> {
        let feed_key = ctx.accounts.feed.key();
        let council = &ctx.accounts.council;
        require!(round == ctx.accounts.feed.round + 1, OracleError::WrongRound);

        let mut vals: Vec<u64> = Vec::with_capacity(MAX_MEMBERS);
        let mut ylds: Vec<u32> = Vec::with_capacity(MAX_MEMBERS);
        let mut seen: Vec<Pubkey> = Vec::with_capacity(MAX_MEMBERS);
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
            vals.push(s.value);
            ylds.push(s.yield_bps);
            sha = s.source_sha;
        }
        require!(vals.len() >= council.threshold as usize, OracleError::NotEnoughReveals);

        let new_value = median_u64(&mut vals);
        let new_yield = median_u64(&mut ylds.iter().map(|y| *y as u64).collect::<Vec<_>>()) as u32;

        let f = &mut ctx.accounts.feed;
        let old = f.value.max(1);
        let diff = if new_value > old { new_value - old } else { old - new_value };
        let move_bps = (diff as u128 * 10_000 / old as u128) as u64;
        f.round = round;
        f.commits = 0;
        f.reveals = 0;
        if move_bps > f.max_move_bps as u64 {
            // Too big a jump: freeze the feed, so markets go reduce-only.
            f.paused = true;
            emit!(FeedPaused { feed: feed_key, round, attempted: new_value, move_bps });
            return Ok(());
        }
        f.value = new_value;
        f.yield_bps = new_yield;
        f.source_sha = sha;
        f.push_history(round, new_value);
        f.as_of = Clock::get()?.unix_timestamp;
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

    /// Admin unpauses after checking a large move is genuine.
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

    pub fn unpause(ctx: Context<AdminFeed>, value: u64, yield_bps: u32) -> Result<()> {
        require_keys_eq!(ctx.accounts.council.admin, ctx.accounts.admin.key(), OracleError::Unauthorized);
        let f = &mut ctx.accounts.feed;
        f.value = value;
        f.yield_bps = yield_bps;
        f.paused = false;
        f.as_of = Clock::get()?.unix_timestamp;
        let r = f.round;
        f.push_history(r, value);
        Ok(())
    }
}

pub fn commitment_hash(value: u64, yield_bps: u32, source_sha: &[u8; 32], salt: &[u8; 32], member: &Pubkey) -> [u8; 32] {
    hashv(&[&value.to_le_bytes()[..], &yield_bps.to_le_bytes()[..], &source_sha[..], &salt[..], member.as_ref()]).to_bytes()
}

pub fn median_u64(v: &mut [u64]) -> u64 {
    v.sort_unstable();
    let n = v.len();
    if n % 2 == 1 { v[n / 2] } else { ((v[n / 2 - 1] as u128 + v[n / 2] as u128) / 2) as u64 }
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
}

#[derive(Accounts)]
pub struct InitCouncil<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Council::INIT_SPACE, seeds = [COUNCIL_SEED], bump)]
    pub council: Account<'info, Council>,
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
#[instruction(round: u64)]
pub struct Commit<'info> {
    #[account(mut)]
    pub member: Signer<'info>,
    #[account(seeds = [COUNCIL_SEED], bump = council.bump)]
    pub council: Account<'info, Council>,
    #[account(mut, has_one = council)]
    pub feed: Box<Account<'info, Feed>>,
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

#[event]
pub struct RoundAborted {
    pub feed: Pubkey,
    pub round: u64,
    pub closed: u8,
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
pub struct FeedUpdated {
    pub feed: Pubkey,
    pub round: u64,
    pub value: u64,
    pub yield_bps: u32,
}

#[event]
pub struct FeedPaused {
    pub feed: Pubkey,
    pub round: u64,
    pub attempted: u64,
    pub move_bps: u64,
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
}
