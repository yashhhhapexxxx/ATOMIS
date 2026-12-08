//! `redeem_for`: permissionless payout after resolution. The keeper pays a winner's shares out to the owner's
//! USDC account, closes the shares account and refunds its rent to the owner. Same LiteSVM setup as e2e.rs.
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    solana_clock::Clock,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_program_pack::Pack,
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SPL_TOKEN: Pubkey = spl_token_interface::ID;
const CB: Pubkey = anchor_lang::pubkey!("ComputeBudget111111111111111111111111111111");

fn cu(limit: u32) -> Instruction {
    let mut data = vec![2u8];
    data.extend_from_slice(&limit.to_le_bytes());
    Instruction { program_id: CB, accounts: vec![], data }
}

fn send(svm: &mut LiteSVM, ixs: &[Instruction], payer: &Keypair, signers: &[&Keypair]) -> Result<(), String> {
    let mut all = vec![cu(1_400_000)];
    all.extend_from_slice(ixs);
    let bh = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&all, Some(&payer.pubkey()), &bh);
    let mut s: Vec<&Keypair> = vec![payer];
    for k in signers { if k.pubkey() != payer.pubkey() { s.push(k) } }
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &s).unwrap();
    let r = svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}\n{}", e.err, e.meta.logs.join("\n")));
    svm.expire_blockhash();
    r
}

fn load<T: AccountDeserialize>(svm: &LiteSVM, k: &Pubkey) -> T {
    let a = svm.get_account(k).unwrap();
    T::try_deserialize(&mut &a.data[..]).unwrap()
}

fn token_balance(svm: &LiteSVM, k: &Pubkey) -> u64 {
    spl_token_interface::state::Account::unpack(&svm.get_account(k).unwrap().data).unwrap().amount
}

fn advance(svm: &mut LiteSVM, secs: i64) {
    let mut c: Clock = svm.get_sysvar();
    c.unix_timestamp += secs;
    c.slot += 1 + (secs.max(0) as u64) * 2 / 1000;
    svm.set_sysvar(&c);
    svm.warp_to_slot(c.slot);
}

fn create_mint(svm: &mut LiteSVM, payer: &Keypair, mint: &Keypair) {
    let rent = svm.minimum_balance_for_rent_exemption(spl_token_interface::state::Mint::LEN);
    let ixs = [
        anchor_lang::solana_program::system_instruction::create_account(
            &payer.pubkey(), &mint.pubkey(), rent, spl_token_interface::state::Mint::LEN as u64, &SPL_TOKEN),
        spl_token_interface::instruction::initialize_mint2(&SPL_TOKEN, &mint.pubkey(), &payer.pubkey(), None, 6).unwrap(),
    ];
    send(svm, &ixs, payer, &[mint]).unwrap();
}

fn create_ata(svm: &mut LiteSVM, payer: &Keypair, mint: &Pubkey, owner: &Pubkey, amount: u64) -> Pubkey {
    let acct = Keypair::new();
    let rent = svm.minimum_balance_for_rent_exemption(spl_token_interface::state::Account::LEN);
    let mut ixs = vec![
        anchor_lang::solana_program::system_instruction::create_account(
            &payer.pubkey(), &acct.pubkey(), rent, spl_token_interface::state::Account::LEN as u64, &SPL_TOKEN),
        spl_token_interface::instruction::initialize_account3(&SPL_TOKEN, &acct.pubkey(), mint, owner).unwrap(),
    ];
    if amount > 0 {
        ixs.push(spl_token_interface::instruction::mint_to(&SPL_TOKEN, mint, &acct.pubkey(), &payer.pubkey(), &[], amount).unwrap());
    }
    send(svm, &ixs, payer, &[&acct]).unwrap();
    acct.pubkey()
}

fn member_pda(council: &Pubkey, member: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[blocks_oracle::MEMBER_SEED, council.as_ref(), member.as_ref()], &blocks_oracle::ID).0
}

fn feed_id(s: &str) -> [u8; 16] {
    let mut id = [0u8; 16];
    id[..s.len()].copy_from_slice(s.as_bytes());
    id
}

/// One full oracle round: 3 of 5 members commit + reveal, then finalize.
fn oracle_round(svm: &mut LiteSVM, admin: &Keypair, members: &[Keypair], feed: Pubkey, round: u64, value: u64, yield_bps: u32) -> Result<(), String> {
    let council = Pubkey::find_program_address(&[blocks_oracle::COUNCIL_SEED], &blocks_oracle::ID).0;
    let sha = [7u8; 32];
    let mut subs = vec![];
    for (i, m) in members.iter().take(3).enumerate() {
        let salt = [i as u8 + 1; 32];
        let v = value + (i as u64) * 1000 - 1000;
        let h = blocks_oracle::commitment_hash(v, yield_bps, &sha, &salt, &m.pubkey());
        let sub = Pubkey::find_program_address(
            &[blocks_oracle::SUB_SEED, feed.as_ref(), &round.to_le_bytes(), m.pubkey().as_ref()], &blocks_oracle::ID).0;
        subs.push((sub, v, salt, m));
        let ix = Instruction::new_with_bytes(blocks_oracle::ID,
            &blocks_oracle::instruction::Commit { round, commitment: h }.data(),
            blocks_oracle::accounts::Commit { member: m.pubkey(), council, feed, member_state: member_pda(&council, &m.pubkey()), submission: sub, system_program: system_program::ID }.to_account_metas(None));
        send(svm, &[ix], admin, &[m])?;
    }
    advance(svm, 1);
    for (sub, v, salt, m) in &subs {
        let ix = Instruction::new_with_bytes(blocks_oracle::ID,
            &blocks_oracle::instruction::Reveal { round, value: *v, yield_bps, source_sha: sha, salt: *salt }.data(),
            blocks_oracle::accounts::Reveal { member: m.pubkey(), council, feed, member_state: member_pda(&council, &m.pubkey()), submission: *sub }.to_account_metas(None));
        send(svm, &[ix], admin, &[*m])?;
    }
    let mut metas = blocks_oracle::accounts::Finalize { council, feed }.to_account_metas(None);
    for (sub, ..) in &subs { metas.push(anchor_lang::solana_program::instruction::AccountMeta::new_readonly(*sub, false)); }
    let ix = Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::Finalize { round }.data(), metas);
    send(svm, &[ix], admin, &[])
}

struct World {
    svm: LiteSVM,
    admin: Keypair,
    members: Vec<Keypair>,
    feed: Pubkey,
    usdc: Pubkey,
    trader: Keypair,
    trader_usdc: Pubkey,
    lp_usdc: Pubkey,
}

/// A MIAMI-HOME feed at round 1 ($478,673) and a USDC mint with funded admin (creator) and trader accounts.
fn world() -> World {
    let mut svm = LiteSVM::new();
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/");
    svm.add_program(blocks_oracle::ID, &std::fs::read(format!("{dir}blocks_oracle.so")).unwrap()).unwrap();
    svm.add_program(blocks_predict::ID, &std::fs::read(format!("{dir}blocks_predict.so")).unwrap()).unwrap();
    advance(&mut svm, 1_765_000_000);

    let admin = Keypair::new();
    svm.airdrop(&admin.pubkey(), 100_000_000_000).unwrap();
    let members: Vec<Keypair> = (0..5).map(|_| Keypair::new()).collect();
    for m in &members { svm.airdrop(&m.pubkey(), 1_000_000_000).unwrap(); }

    let council = Pubkey::find_program_address(&[blocks_oracle::COUNCIL_SEED], &blocks_oracle::ID).0;
    let stake_mint = Keypair::new();
    create_mint(&mut svm, &admin, &stake_mint);
    let oracle_vault = Pubkey::find_program_address(&[blocks_oracle::VAULT_SEED], &blocks_oracle::ID).0;
    let ix = Instruction::new_with_bytes(blocks_oracle::ID,
        &blocks_oracle::instruction::InitCouncil { members: members.iter().map(|k| k.pubkey()).collect(), threshold: 3 }.data(),
        blocks_oracle::accounts::InitCouncil { admin: admin.pubkey(), council, stake_mint: stake_mint.pubkey(), vault: oracle_vault,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    for m in &members {
        let ms = member_pda(&council, &m.pubkey());
        let ix = Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::RegisterMember {}.data(),
            blocks_oracle::accounts::RegisterMember { member: m.pubkey(), council, member_state: ms, system_program: system_program::ID }.to_account_metas(None));
        send(&mut svm, &[ix], &admin, &[m]).unwrap();
        let member_token = create_ata(&mut svm, &admin, &stake_mint.pubkey(), &m.pubkey(), 1_000_000);
        let ix = Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::StakeMember { amount: 1_000_000 }.data(),
            blocks_oracle::accounts::StakeMember { member: m.pubkey(), council, member_state: ms, member_token, vault: oracle_vault,
                token_program: SPL_TOKEN }.to_account_metas(None));
        send(&mut svm, &[ix], &admin, &[m]).unwrap();
    }

    let id = feed_id("MIAMI-HOME");
    let feed = Pubkey::find_program_address(&[blocks_oracle::FEED_SEED, &id], &blocks_oracle::ID).0;
    let ix = Instruction::new_with_bytes(blocks_oracle::ID,
        &blocks_oracle::instruction::InitFeed { id, initial_value: 478_673_000_000, initial_yield_bps: 665, max_move_bps: 500, max_age_secs: 90 * 86_400, method_hash: [0u8; 32] }.data(),
        blocks_oracle::accounts::InitFeed { admin: admin.pubkey(), council, feed, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    oracle_round(&mut svm, &admin, &members, feed, 1, 478_673_000_000, 665).unwrap();

    let mint = Keypair::new();
    create_mint(&mut svm, &admin, &mint);
    let usdc = mint.pubkey();
    let lp_usdc = create_ata(&mut svm, &admin, &usdc, &admin.pubkey(), 1_000_000_000_000);
    let trader = Keypair::new();
    svm.airdrop(&trader.pubkey(), 5_000_000_000).unwrap();
    let trader_usdc = create_ata(&mut svm, &admin, &usdc, &trader.pubkey(), 1_000_000_000);
    World { svm, admin, members, feed, usdc, trader, trader_usdc, lp_usdc }
}

fn redeem_for_ix(owner: &Pubkey, market: Pubkey, vault: Pubkey, owner_usdc: Pubkey) -> Instruction {
    let shares = Pubkey::find_program_address(&[blocks_predict::SHARES_SEED, market.as_ref(), owner.as_ref()], &blocks_predict::ID).0;
    Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::RedeemFor {}.data(),
        blocks_predict::accounts::RedeemFor { owner: *owner, market, vault, shares, owner_usdc, token_program: SPL_TOKEN }.to_account_metas(None))
}

/// Creates a print market for `round_target` at `strike_bps` and buys YES with `amount` USDC from the trader.
fn market_with_yes_buy(w: &mut World, round_target: u64, strike_bps: i32, expiry: i64, amount: u64) -> (Pubkey, Pubkey, Pubkey) {
    let pm = Pubkey::find_program_address(&[blocks_predict::PM_SEED, w.feed.as_ref(), &round_target.to_le_bytes(), &strike_bps.to_le_bytes()], &blocks_predict::ID).0;
    let pm_vault = Pubkey::find_program_address(&[blocks_predict::PM_VAULT_SEED, pm.as_ref()], &blocks_predict::ID).0;
    let ix = Instruction::new_with_bytes(blocks_predict::ID,
        &blocks_predict::instruction::CreateMarket { round_target, strike_bps, expiry_ts: expiry, liquidity_l: 100, p0_bps: 5_000 }.data(),
        blocks_predict::accounts::CreateMarket { creator: w.admin.pubkey(), feed: w.feed, usdc_mint: w.usdc, market: pm, vault: pm_vault, creator_usdc: w.lp_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut w.svm, &[ix], &w.admin, &[]).unwrap();
    let shares = Pubkey::find_program_address(&[blocks_predict::SHARES_SEED, pm.as_ref(), w.trader.pubkey().as_ref()], &blocks_predict::ID).0;
    let ix = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Buy { yes: true, amount, min_shares: 0 }.data(),
        blocks_predict::accounts::Trade { owner: w.trader.pubkey(), market: pm, feed: w.feed, vault: pm_vault, shares, user_usdc: w.trader_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut w.svm, &[ix], &w.trader, &[]).unwrap();
    (pm, pm_vault, shares)
}

/// Resolves the Miami ≥ +0.3% market to YES with a +0.4% print.
fn resolved_yes_market(w: &mut World) -> (Pubkey, Pubkey, Pubkey) {
    let now: Clock = w.svm.get_sysvar();
    let (pm, vault, shares) = market_with_yes_buy(w, 2, 30, now.unix_timestamp + 10 * 86_400, 20_000_000);
    advance(&mut w.svm, 11 * 86_400);
    oracle_round(&mut w.svm, &w.admin, &w.members, w.feed, 2, 480_587_692_000, 666).unwrap();
    let resolve = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Resolve {}.data(),
        blocks_predict::accounts::Resolve { market: pm, feed: w.feed }.to_account_metas(None));
    send(&mut w.svm, &[resolve], &w.admin, &[]).unwrap();
    (pm, vault, shares)
}

#[test]
fn keeper_pays_winner_and_closes_shares_with_rent_to_owner() {
    let mut w = world();
    let (pm, vault, shares) = resolved_yes_market(&mut w);
    let s: blocks_predict::UserShares = load(&w.svm, &shares);
    assert!(s.yes > 0);
    let usdc_before = token_balance(&w.svm, &w.trader_usdc);
    let sol_before = w.svm.get_balance(&w.trader.pubkey()).unwrap_or(0);
    // the admin (the keeper) pays the fee; the owner signs nothing
    send(&mut w.svm, &[redeem_for_ix(&w.trader.pubkey(), pm, vault, w.trader_usdc)], &w.admin, &[]).unwrap();
    assert_eq!(token_balance(&w.svm, &w.trader_usdc) - usdc_before, s.yes, "winning YES shares pay 1 USDC each");
    assert!(w.svm.get_account(&shares).map(|a| a.lamports == 0).unwrap_or(true), "shares account is closed");
    assert!(w.svm.get_balance(&w.trader.pubkey()).unwrap_or(0) > sol_before, "rent goes back to the owner");
}

#[test]
fn owner_usdc_must_belong_to_the_owner() {
    let mut w = world();
    let (pm, vault, shares) = resolved_yes_market(&mut w);
    let stranger = Keypair::new();
    let stranger_usdc = create_ata(&mut w.svm, &w.admin, &w.usdc, &stranger.pubkey(), 0);
    let r = send(&mut w.svm, &[redeem_for_ix(&w.trader.pubkey(), pm, vault, stranger_usdc)], &w.admin, &[]);
    assert!(r.is_err(), "paying someone else's token account must fail");
    assert!(w.svm.get_account(&shares).is_some(), "shares stay open after a refused payout");
}

#[test]
fn redeeming_twice_fails() {
    let mut w = world();
    let (pm, vault, _shares) = resolved_yes_market(&mut w);
    send(&mut w.svm, &[redeem_for_ix(&w.trader.pubkey(), pm, vault, w.trader_usdc)], &w.admin, &[]).unwrap();
    let r = send(&mut w.svm, &[redeem_for_ix(&w.trader.pubkey(), pm, vault, w.trader_usdc)], &w.admin, &[]);
    assert!(r.is_err(), "the shares account is closed after the first payout");
}

#[test]
fn redeeming_before_resolution_fails() {
    let mut w = world();
    let now: Clock = w.svm.get_sysvar();
    let (pm, vault, shares) = market_with_yes_buy(&mut w, 2, 30, now.unix_timestamp + 10 * 86_400, 20_000_000);
    let r = send(&mut w.svm, &[redeem_for_ix(&w.trader.pubkey(), pm, vault, w.trader_usdc)], &w.admin, &[]);
    assert!(r.is_err(), "no payout before the market resolves");
    assert!(w.svm.get_account(&shares).is_some(), "shares untouched");
}

#[test]
fn voided_market_pays_fifty_cents_per_share() {
    let mut w = world();
    let now: Clock = w.svm.get_sysvar();
    let (pm, vault, shares) = market_with_yes_buy(&mut w, 9, 0, now.unix_timestamp + 100, 2_000_000);
    advance(&mut w.svm, 100 + blocks_predict::VOID_GRACE_SECS + 1);
    let void = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::VoidMarket {}.data(),
        blocks_predict::accounts::Resolve { market: pm, feed: w.feed }.to_account_metas(None));
    send(&mut w.svm, &[void], &w.admin, &[]).unwrap();
    let s: blocks_predict::UserShares = load(&w.svm, &shares);
    let before = token_balance(&w.svm, &w.trader_usdc);
    send(&mut w.svm, &[redeem_for_ix(&w.trader.pubkey(), pm, vault, w.trader_usdc)], &w.admin, &[]).unwrap();
    assert_eq!(token_balance(&w.svm, &w.trader_usdc) - before, (s.yes + s.no) / 2, "voided market refunds $0.50 per share");
}

