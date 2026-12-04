//! blocks_game: the game layer, scored only from on-chain truth.
//! - Player profile; World ID nullifier set by a backend authority after verifying the proof off-chain.
//!   Leaderboards count only verified, non-bot players.
//! - Forecasts: commit a probability on a pm-AMM market before expiry; after resolution anyone can
//!   score it (Brier score). Accuracy, not volume, drives rank (fixes the wash-trading failure mode).
//! - Guess the Price: guess a feed's next value; scored by % error when the oracle publishes it.
//! - Duels: two players each back a tile for N seconds with an escrowed stake; the tile with the
//!   better % move (from oracle values) wins the pot.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use blocks_oracle::Feed;
use blocks_predict::PmMarket;

declare_id!("2QLzaaG5HztcaEN6a3VfeLt7hKq4mgE6USVqFdgoFiN6");

pub const CONFIG_SEED: &[u8] = b"config";
pub const PLAYER_SEED: &[u8] = b"player";
pub const FORECAST_SEED: &[u8] = b"forecast";
pub const GUESS_SEED: &[u8] = b"guess";
pub const DUEL_SEED: &[u8] = b"duel";
pub const DUEL_VAULT_SEED: &[u8] = b"duel_vault";
const SEC_PER_DAY: i64 = 86_400;

#[program]
pub mod blocks_game {
    use super::*;

    pub fn init_config(ctx: Context<InitConfig>, world_authority: Pubkey, season: u16) -> Result<()> {
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.world_authority = world_authority;
        c.season = season;
        c.bump = ctx.bumps.config;
        Ok(())
    }

    pub fn register(ctx: Context<Register>, handle: [u8; 16]) -> Result<()> {
        let p = &mut ctx.accounts.player;
        p.authority = ctx.accounts.authority.key();
        p.handle = handle;
        p.season = ctx.accounts.config.season;
        p.bump = ctx.bumps.player;
        Ok(())
    }

    /// Called by the backend after it verified a World ID proof with World's API.
    /// One nullifier per player; the nullifier PDA makes reuse across wallets impossible.
    pub fn set_world_id(ctx: Context<SetWorldId>, nullifier: [u8; 32]) -> Result<()> {
        require_keys_eq!(ctx.accounts.world_authority.key(), ctx.accounts.config.world_authority, GameError::Unauthorized);
        let p = &mut ctx.accounts.player;
        require!(p.world_nullifier.is_none(), GameError::AlreadyVerified);
        p.world_nullifier = Some(nullifier);
        ctx.accounts.nullifier_lock.player = p.key();
        Ok(())
    }

    /// Admin marks demo bots so the UI and leaderboards can exclude them.
    pub fn flag_bot(ctx: Context<FlagBot>, is_bot: bool) -> Result<()> {
        require_keys_eq!(ctx.accounts.admin.key(), ctx.accounts.config.admin, GameError::Unauthorized);
        ctx.accounts.player.is_bot = is_bot;
        Ok(())
    }

    // ---------------- forecasts (Brier) ----------------

    pub fn forecast(ctx: Context<MakeForecast>, p_yes_bps: u16) -> Result<()> {
        require!(p_yes_bps <= 10_000, GameError::BadParams);
        let m = &ctx.accounts.market;
        require!(!m.resolved && Clock::get()?.unix_timestamp < m.expiry_ts, GameError::Closed);
        // G1: no forecasting once the print is out (outcome known).
        require!(ctx.accounts.feed.round < m.round_target, GameError::Closed);
        let f = &mut ctx.accounts.forecast;
        f.player = ctx.accounts.player.key();
        f.market = m.key();
        f.p_yes_bps = p_yes_bps;
        f.made_at = Clock::get()?.unix_timestamp;
        Ok(())
    }

    /// Permissionless. Brier = (p − outcome)², stored ×1e8 (bps²). Lower is better.
    pub fn score_forecast(ctx: Context<ScoreForecast>) -> Result<()> {
        let m = &ctx.accounts.market;
        require!(m.resolved, GameError::NotReady);
        let o: i64 = if m.outcome_yes { 10_000 } else { 0 };
        let d = ctx.accounts.forecast.p_yes_bps as i64 - o;
        let brier = (d * d) as u64; // 0 … 1e8
        let p = &mut ctx.accounts.player;
        p.brier_sum += brier;
        p.n_forecasts += 1;
        // XP: 0–100 per forecast, 100 for a perfect call, 75 for a coin-flip 50%.
        let xp = 100 - brier / 1_000_000;
        p.xp += xp;
        bump_streak(p, Clock::get()?.unix_timestamp);
        emit!(ForecastScored { player: p.key(), market: m.key(), brier, xp });
        Ok(())
    }

    // ---------------- Guess the Price ----------------

    pub fn guess(ctx: Context<MakeGuess>, round_target: u64, value: u64) -> Result<()> {
        let feed = &ctx.accounts.feed;
        require!(round_target == feed.round + 1, GameError::BadParams);
        let g = &mut ctx.accounts.guess;
        g.player = ctx.accounts.player.key();
        g.feed = feed.key();
        g.round_target = round_target;
        g.value = value;
        Ok(())
    }

    /// Permissionless once the oracle reaches the round. XP = 200 at 0% error, 0 at ≥ 2% error.
    pub fn score_guess(ctx: Context<ScoreGuess>) -> Result<()> {
        let feed = &ctx.accounts.feed;
        let g = &ctx.accounts.guess;
        require!(feed.round >= g.round_target, GameError::NotReady);
        // G2: compare with the value of the guessed month, not the latest one.
        let actual = feed.value_at(g.round_target).ok_or(GameError::NotReady)?.max(1);
        let err_bps = (g.value.abs_diff(actual) as u128 * 10_000 / actual as u128) as u64;
        let xp = 200u64.saturating_sub(err_bps); // 1bp error = −1 XP
        let p = &mut ctx.accounts.player;
        p.xp += xp;
        p.guesses += 1;
        bump_streak(p, Clock::get()?.unix_timestamp);
        emit!(GuessScored { player: p.key(), feed: feed.key(), guess: g.value, actual, err_bps, xp });
        Ok(())
    }

    // ---------------- duels ----------------

    pub fn create_duel(ctx: Context<CreateDuel>, nonce: u64, stake: u64, duration_secs: i64) -> Result<()> {
        require!(stake >= 1_000_000 && duration_secs >= 60, GameError::BadParams);
        token::transfer(CpiContext::new(ctx.accounts.token_program.key(), Transfer {
            from: ctx.accounts.user_usdc.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
            authority: ctx.accounts.authority.to_account_info(),
        }), stake)?;
        let d = &mut ctx.accounts.duel;
        d.a = ctx.accounts.player.key();
        d.a_wallet = ctx.accounts.authority.key();
        d.feed_a = ctx.accounts.feed.key();
        d.stake = stake;
        d.duration_secs = duration_secs;
        d.nonce = nonce;
        d.usdc_mint = ctx.accounts.usdc_mint.key();
        d.bump = ctx.bumps.duel;
        Ok(())
    }

    /// G3: creator can cancel an unaccepted duel and get the stake back.
    pub fn cancel_duel(ctx: Context<CancelDuel>) -> Result<()> {
        let d = &ctx.accounts.duel;
        require!(d.b == Pubkey::default() && !d.settled, GameError::Closed);
        let seeds: &[&[u8]] = &[DUEL_SEED, d.a_wallet.as_ref(), &d.nonce.to_le_bytes(), &[d.bump]];
        vault_pay(ctx.accounts.token_program.key(), &ctx.accounts.vault.to_account_info(), &ctx.accounts.a_usdc.to_account_info(),
                  &ctx.accounts.duel.to_account_info(), seeds, d.stake)?;
        ctx.accounts.duel.settled = true;
        Ok(())
    }

    /// B accepts by backing their own tile; the clock and both start values are snapshotted now.
    pub fn accept_duel(ctx: Context<AcceptDuel>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let d = &ctx.accounts.duel;
        require!(d.b == Pubkey::default(), GameError::Closed);
        require!(ctx.accounts.feed_a.key() == d.feed_a, GameError::BadParams);
        require!(ctx.accounts.feed_a.is_usable(now) && ctx.accounts.feed_b.is_usable(now), GameError::NotReady);
        require!(ctx.accounts.player.key() != d.a, GameError::BadParams);
        token::transfer(CpiContext::new(ctx.accounts.token_program.key(), Transfer {
            from: ctx.accounts.user_usdc.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
            authority: ctx.accounts.authority.to_account_info(),
        }), d.stake)?;
        let d = &mut ctx.accounts.duel;
        d.b = ctx.accounts.player.key();
        d.b_wallet = ctx.accounts.authority.key();
        d.feed_b = ctx.accounts.feed_b.key();
        d.start_a = ctx.accounts.feed_a.value;
        d.start_b = ctx.accounts.feed_b.value;
        d.start_ts = now;
        Ok(())
    }

    /// Permissionless after the duel ends. Better % move wins the pot; exact tie refunds both.
    pub fn settle_duel(ctx: Context<SettleDuel>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let d = &ctx.accounts.duel;
        require!(d.b != Pubkey::default() && !d.settled, GameError::Closed);
        require!(now >= d.start_ts + d.duration_secs, GameError::NotReady);
        let ra = (ctx.accounts.feed_a.value as i128 - d.start_a as i128) * 1_000_000 / d.start_a.max(1) as i128;
        let rb = (ctx.accounts.feed_b.value as i128 - d.start_b as i128) * 1_000_000 / d.start_b.max(1) as i128;
        let pot = d.stake * 2;
        let seeds: &[&[u8]] = &[DUEL_SEED, d.a_wallet.as_ref(), &d.nonce.to_le_bytes(), &[d.bump]];
        let tp = ctx.accounts.token_program.key();
        let vault = ctx.accounts.vault.to_account_info();
        let auth = ctx.accounts.duel.to_account_info();
        let a_to = ctx.accounts.a_usdc.to_account_info();
        let b_to = ctx.accounts.b_usdc.to_account_info();
        let winner = if ra > rb { 1 } else if rb > ra { 2 } else { 0 };
        match winner {
            1 => vault_pay(tp, &vault, &a_to, &auth, seeds, pot)?,
            2 => vault_pay(tp, &vault, &b_to, &auth, seeds, pot)?,
            _ => { vault_pay(tp, &vault, &a_to, &auth, seeds, d.stake)?; vault_pay(tp, &vault, &b_to, &auth, seeds, d.stake)?; }
        }
        let now_ts = now;
        if winner == 1 { ctx.accounts.player_a.duel_wins += 1; ctx.accounts.player_a.xp += 150; bump_streak(&mut ctx.accounts.player_a, now_ts); }
        if winner == 2 { ctx.accounts.player_b.duel_wins += 1; ctx.accounts.player_b.xp += 150; bump_streak(&mut ctx.accounts.player_b, now_ts); }
        ctx.accounts.duel.settled = true;
        emit!(DuelSettled { duel: ctx.accounts.duel.key(), move_a_ppm: ra as i64, move_b_ppm: rb as i64, winner });
        Ok(())
    }
}

fn vault_pay<'info>(tp: Pubkey, from: &AccountInfo<'info>, to: &AccountInfo<'info>, auth: &AccountInfo<'info>, seeds: &[&[u8]], amount: u64) -> Result<()> {
    token::transfer(CpiContext::new_with_signer(tp, Transfer { from: from.clone(), to: to.clone(), authority: auth.clone() }, &[seeds]), amount)
}

fn bump_streak(p: &mut Player, now: i64) {
    let day = now / SEC_PER_DAY;
    if p.last_active_day == day {
        return;
    }
    p.streak = if p.last_active_day + 1 == day { p.streak + 1 } else { 1 };
    p.last_active_day = day;
}

// ---------------- state ----------------

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub world_authority: Pubkey,
    pub season: u16,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Player {
    pub authority: Pubkey,
    pub handle: [u8; 16],
    pub season: u16,
    pub world_nullifier: Option<[u8; 32]>,
    pub is_bot: bool,
    pub xp: u64,
    pub streak: u32,
    pub last_active_day: i64,
    /// Σ Brier ×1e8; average = brier_sum / n_forecasts
    pub brier_sum: u64,
    pub n_forecasts: u32,
    pub guesses: u32,
    pub duel_wins: u32,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct NullifierLock {
    pub player: Pubkey,
}

#[account]
#[derive(InitSpace)]
pub struct Forecast {
    pub player: Pubkey,
    pub market: Pubkey,
    pub p_yes_bps: u16,
    pub made_at: i64,
}

#[account]
#[derive(InitSpace)]
pub struct Guess {
    pub player: Pubkey,
    pub feed: Pubkey,
    pub round_target: u64,
    pub value: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Duel {
    pub a: Pubkey,
    pub a_wallet: Pubkey,
    pub b: Pubkey,
    pub b_wallet: Pubkey,
    pub feed_a: Pubkey,
    pub feed_b: Pubkey,
    pub usdc_mint: Pubkey,
    pub stake: u64,
    pub start_a: u64,
    pub start_b: u64,
    pub start_ts: i64,
    pub duration_secs: i64,
    pub nonce: u64,
    pub settled: bool,
    pub bump: u8,
}

// ---------------- contexts ----------------

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Register<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(init, payer = authority, space = 8 + Player::INIT_SPACE, seeds = [PLAYER_SEED, authority.key().as_ref()], bump)]
    pub player: Account<'info, Player>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(nullifier: [u8; 32])]
pub struct SetWorldId<'info> {
    #[account(mut)]
    pub world_authority: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub player: Account<'info, Player>,
    /// Exists once per nullifier → the same human can't verify a second wallet.
    #[account(init, payer = world_authority, space = 8 + NullifierLock::INIT_SPACE, seeds = [b"nullifier", nullifier.as_ref()], bump)]
    pub nullifier_lock: Account<'info, NullifierLock>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FlagBot<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub player: Account<'info, Player>,
}

#[derive(Accounts)]
pub struct MakeForecast<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(has_one = authority, seeds = [PLAYER_SEED, authority.key().as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(has_one = feed)]
    pub market: Box<Account<'info, PmMarket>>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(init, payer = authority, space = 8 + Forecast::INIT_SPACE,
              seeds = [FORECAST_SEED, player.key().as_ref(), market.key().as_ref()], bump)]
    pub forecast: Account<'info, Forecast>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ScoreForecast<'info> {
    /// receives the forecast account's rent
    #[account(mut, address = player.authority @ GameError::Unauthorized)]
    pub authority: SystemAccount<'info>,
    #[account(mut)]
    pub player: Account<'info, Player>,
    pub market: Box<Account<'info, PmMarket>>,
    #[account(mut, close = authority, has_one = player, has_one = market)]
    pub forecast: Account<'info, Forecast>,
}

#[derive(Accounts)]
#[instruction(round_target: u64)]
pub struct MakeGuess<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(has_one = authority, seeds = [PLAYER_SEED, authority.key().as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(init, payer = authority, space = 8 + Guess::INIT_SPACE,
              seeds = [GUESS_SEED, player.key().as_ref(), feed.key().as_ref(), &round_target.to_le_bytes()], bump)]
    pub guess: Account<'info, Guess>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ScoreGuess<'info> {
    #[account(mut, address = player.authority @ GameError::Unauthorized)]
    pub authority: SystemAccount<'info>,
    #[account(mut)]
    pub player: Account<'info, Player>,
    pub feed: Box<Account<'info, Feed>>,
    #[account(mut, close = authority, has_one = player, has_one = feed)]
    pub guess: Account<'info, Guess>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct CreateDuel<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(has_one = authority, seeds = [PLAYER_SEED, authority.key().as_ref()], bump = player.bump)]
    pub player: Box<Account<'info, Player>>,
    pub feed: Box<Account<'info, Feed>>,
    pub usdc_mint: Box<Account<'info, Mint>>,
    #[account(init, payer = authority, space = 8 + Duel::INIT_SPACE,
              seeds = [DUEL_SEED, authority.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub duel: Box<Account<'info, Duel>>,
    #[account(init, payer = authority, seeds = [DUEL_VAULT_SEED, duel.key().as_ref()], bump,
              token::mint = usdc_mint, token::authority = duel)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = usdc_mint, token::authority = authority)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AcceptDuel<'info> {
    pub authority: Signer<'info>,
    #[account(has_one = authority, seeds = [PLAYER_SEED, authority.key().as_ref()], bump = player.bump)]
    pub player: Box<Account<'info, Player>>,
    #[account(mut)]
    pub duel: Box<Account<'info, Duel>>,
    pub feed_a: Box<Account<'info, Feed>>,
    pub feed_b: Box<Account<'info, Feed>>,
    #[account(mut, seeds = [DUEL_VAULT_SEED, duel.key().as_ref()], bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = duel.usdc_mint, token::authority = authority)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SettleDuel<'info> {
    #[account(mut, has_one = feed_a, has_one = feed_b)]
    pub duel: Box<Account<'info, Duel>>,
    pub feed_a: Box<Account<'info, Feed>>,
    pub feed_b: Box<Account<'info, Feed>>,
    #[account(mut, address = duel.a)]
    pub player_a: Box<Account<'info, Player>>,
    #[account(mut, address = duel.b)]
    pub player_b: Box<Account<'info, Player>>,
    #[account(mut, seeds = [DUEL_VAULT_SEED, duel.key().as_ref()], bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = duel.usdc_mint, token::authority = duel.a_wallet)]
    pub a_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = duel.usdc_mint, token::authority = duel.b_wallet)]
    pub b_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CancelDuel<'info> {
    #[account(address = duel.a_wallet @ GameError::Unauthorized)]
    pub authority: Signer<'info>,
    #[account(mut)]
    pub duel: Box<Account<'info, Duel>>,
    #[account(mut, seeds = [DUEL_VAULT_SEED, duel.key().as_ref()], bump)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = duel.usdc_mint, token::authority = duel.a_wallet)]
    pub a_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

// ---------------- events / errors ----------------

#[event]
pub struct ForecastScored { pub player: Pubkey, pub market: Pubkey, pub brier: u64, pub xp: u64 }
#[event]
pub struct GuessScored { pub player: Pubkey, pub feed: Pubkey, pub guess: u64, pub actual: u64, pub err_bps: u64, pub xp: u64 }
#[event]
pub struct DuelSettled { pub duel: Pubkey, pub move_a_ppm: i64, pub move_b_ppm: i64, pub winner: u8 }

#[error_code]
pub enum GameError {
    #[msg("Unauthorized")] Unauthorized,
    #[msg("Already World ID verified")] AlreadyVerified,
    #[msg("Bad parameters")] BadParams,
    #[msg("Closed")] Closed,
    #[msg("Not ready yet")] NotReady,
}
