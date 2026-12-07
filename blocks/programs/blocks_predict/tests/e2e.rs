//! End-to-end on LiteSVM, using the real Zillow Miami numbers from data/SNAPSHOT.md:
//!   oracle council (3-of-5) → feed update → perp LP + long that earns rent → funding crank →
//!   liquidation guard → pm-AMM print market → resolve → redeem → parlay.
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::{AccountMeta, Instruction}, system_program},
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
        // members disagree slightly; median must win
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
    for (sub, ..) in &subs { metas.push(AccountMeta::new_readonly(*sub, false)); }
    let ix = Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::Finalize { round }.data(), metas);
    send(svm, &[ix], admin, &[])
}

#[test]
fn e2e_oracle_perps_predict() {
    let mut svm = LiteSVM::new();
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/");
    svm.add_program(blocks_oracle::ID, &std::fs::read(format!("{dir}blocks_oracle.so")).unwrap()).unwrap();
    svm.add_program(blocks_perps::ID, &std::fs::read(format!("{dir}blocks_perps.so")).unwrap()).unwrap();
    svm.add_program(blocks_predict::ID, &std::fs::read(format!("{dir}blocks_predict.so")).unwrap()).unwrap();
    advance(&mut svm, 1_765_000_000); // realistic clock

    let admin = Keypair::new();
    svm.airdrop(&admin.pubkey(), 100_000_000_000).unwrap();
    let members: Vec<Keypair> = (0..5).map(|_| Keypair::new()).collect();
    for m in &members { svm.airdrop(&m.pubkey(), 1_000_000_000).unwrap(); }

    // ---------- oracle ----------
    let council = Pubkey::find_program_address(&[blocks_oracle::COUNCIL_SEED], &blocks_oracle::ID).0;
    let stake_mint = Keypair::new();
    create_mint(&mut svm, &admin, &stake_mint);
    let oracle_vault = Pubkey::find_program_address(&[blocks_oracle::VAULT_SEED], &blocks_oracle::ID).0;
    let ix = Instruction::new_with_bytes(blocks_oracle::ID,
        &blocks_oracle::instruction::InitCouncil { members: members.iter().map(|k| k.pubkey()).collect(), threshold: 3 }.data(),
        blocks_oracle::accounts::InitCouncil { admin: admin.pubkey(), council, stake_mint: stake_mint.pubkey(), vault: oracle_vault,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();

    // every member registers and stakes before it may commit (min_stake defaults to 1)
    let stake_amount = 1_000_000u64;
    for m in &members {
        let ms = member_pda(&council, &m.pubkey());
        let ix = Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::RegisterMember {}.data(),
            blocks_oracle::accounts::RegisterMember { member: m.pubkey(), council, member_state: ms, system_program: system_program::ID }.to_account_metas(None));
        send(&mut svm, &[ix], &admin, &[m]).unwrap();
        let member_token = create_ata(&mut svm, &admin, &stake_mint.pubkey(), &m.pubkey(), stake_amount);
        let ix = Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::StakeMember { amount: stake_amount }.data(),
            blocks_oracle::accounts::StakeMember { member: m.pubkey(), council, member_state: ms, member_token, vault: oracle_vault,
                token_program: SPL_TOKEN }.to_account_metas(None));
        send(&mut svm, &[ix], &admin, &[m]).unwrap();
    }

    // MIAMI-HOME: Zillow ZHVI Oct 2026 = $478,673 → index value in dollars×1e6; yield 665 bps
    let id = feed_id("MIAMI-HOME");
    let feed = Pubkey::find_program_address(&[blocks_oracle::FEED_SEED, &id], &blocks_oracle::ID).0;
    let ix = Instruction::new_with_bytes(blocks_oracle::ID,
        &blocks_oracle::instruction::InitFeed { id, initial_value: 478_673_000_000, initial_yield_bps: 665, max_move_bps: 500, max_age_secs: 90 * 86_400, method_hash: [0u8; 32] }.data(),
        blocks_oracle::accounts::InitFeed { admin: admin.pubkey(), council, feed, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();

    oracle_round(&mut svm, &admin, &members, feed, 1, 478_673_000_000, 665).unwrap();
    let f: blocks_oracle::Feed = load(&svm, &feed);
    assert_eq!(f.round, 1);
    assert_eq!(f.value, 478_673_000_000, "median of 3 reveals");

    // ---------- USDC + perps ----------
    let mint = Keypair::new();
    create_mint(&mut svm, &admin, &mint);
    let usdc = mint.pubkey();
    let lp_usdc = create_ata(&mut svm, &admin, &usdc, &admin.pubkey(), 1_000_000_000_000);
    let trader = Keypair::new();
    svm.airdrop(&trader.pubkey(), 5_000_000_000).unwrap();
    let trader_usdc = create_ata(&mut svm, &admin, &usdc, &trader.pubkey(), 1_000_000_000);

    let market = Pubkey::find_program_address(&[blocks_perps::MARKET_SEED, feed.as_ref()], &blocks_perps::ID).0;
    let vault = Pubkey::find_program_address(&[blocks_perps::VAULT_SEED, market.as_ref()], &blocks_perps::ID).0;
    let params = blocks_perps::MarketParams {
        kappa_bps: 10_000, iota_bps: 0, gamma_bps: 5, usdc_rate_bps: 400, skew_premium_bps: 50,
        max_leverage: 5, oi_cap_side: 50_000_000_000, funding_interval_secs: 8 * 3600,
        insurance_share_bps: 5000, vol_base_bps: 1000, vol_k: 10, vol_min_bps: 500, vol_max_bps: 2500,
    };
    let ix = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::InitMarket { params }.data(),
        blocks_perps::accounts::InitMarket { admin: admin.pubkey(), feed, usdc_mint: usdc, market, vault,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();

    let insurance = Pubkey::find_program_address(&[blocks_perps::INSURANCE_SEED, market.as_ref()], &blocks_perps::ID).0;
    let ins_vault = Pubkey::find_program_address(&[blocks_perps::INS_VAULT_SEED, market.as_ref()], &blocks_perps::ID).0;
    let ix = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::InitInsurance {}.data(),
        blocks_perps::accounts::InitInsurance { admin: admin.pubkey(), market, usdc_mint: usdc, insurance, insurance_vault: ins_vault,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();

    let lp = Pubkey::find_program_address(&[blocks_perps::LP_SEED, market.as_ref(), admin.pubkey().as_ref()], &blocks_perps::ID).0;
    let ix = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::DepositLp { amount: 100_000_000_000 }.data(),
        blocks_perps::accounts::LpCtx { owner: admin.pubkey(), market, feed, vault, lp, user_usdc: lp_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    assert_eq!(token_balance(&svm, &vault), 100_000_000_000);

    // Leverage 6 > max 5 must fail
    let pos = Pubkey::find_program_address(&[blocks_perps::POS_SEED, market.as_ref(), trader.pubkey().as_ref(), &[1]], &blocks_perps::ID).0;
    let open = |lev: u8| Instruction::new_with_bytes(blocks_perps::ID,
        &blocks_perps::instruction::OpenPosition { is_long: true, collateral: 100_000_000, leverage: lev }.data(),
        blocks_perps::accounts::OpenPosition { owner: trader.pubkey(), market, feed, vault, position: pos, owner_usdc: trader_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    assert!(send(&mut svm, &[open(6)], &trader, &[]).is_err());
    // $100 at 2x long Miami
    send(&mut svm, &[open(2)], &trader, &[]).unwrap();
    let p: blocks_perps::Position = load(&svm, &pos);
    assert_eq!(p.size, 200_000_000);

    // funding: too early fails, after 8h works
    let crank = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::CrankFunding {}.data(),
        blocks_perps::accounts::Crank { market, feed }.to_account_metas(None));
    assert!(send(&mut svm, &[crank.clone()], &admin, &[]).is_err());
    advance(&mut svm, 3 * 8 * 3600);
    send(&mut svm, &[crank.clone()], &admin, &[]).unwrap();
    let m: blocks_perps::Market = load(&svm, &market);
    // all-long skew → premium 0.5% (outside clamp) dominates: crowded longs pay
    assert!(m.cum_funding > 0, "crowded long side pays funding, got {}", m.cum_funding);

    // healthy position cannot be liquidated
    let keeper_usdc = create_ata(&mut svm, &admin, &usdc, &admin.pubkey(), 0);
    let liq = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::Liquidate {}.data(),
        blocks_perps::accounts::Liquidate { keeper: admin.pubkey(), market, feed, vault, position: pos, keeper_usdc,
            token_program: SPL_TOKEN, insurance, insurance_vault: ins_vault }.to_account_metas(None));
    assert!(send(&mut svm, &[liq], &admin, &[]).is_err());

    // close
    let before = token_balance(&svm, &trader_usdc);
    let ix = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::ClosePosition {}.data(),
        blocks_perps::accounts::ClosePosition { owner: trader.pubkey(), market, feed, vault, position: pos, owner_usdc: trader_usdc,
            token_program: SPL_TOKEN }.to_account_metas(None));
    send(&mut svm, &[ix], &trader, &[]).unwrap();
    let got = token_balance(&svm, &trader_usdc) - before;
    assert!(got > 90_000_000 && got < 101_000_000, "payout {got}");
    let m: blocks_perps::Market = load(&svm, &market);
    assert_eq!(m.oi_long, 0);

    // ---------- pm-AMM print market ----------
    // "Miami ZHVI next print ≥ +0.3% vs Oct 2026?"
    let round_target = 2u64;
    let strike_bps = 30i32;
    let now: Clock = svm.get_sysvar();
    let expiry = now.unix_timestamp + 10 * 86_400;
    let pm = Pubkey::find_program_address(&[blocks_predict::PM_SEED, feed.as_ref(), &round_target.to_le_bytes(), &strike_bps.to_le_bytes()], &blocks_predict::ID).0;
    let pm_vault = Pubkey::find_program_address(&[blocks_predict::PM_VAULT_SEED, pm.as_ref()], &blocks_predict::ID).0;
    let ix = Instruction::new_with_bytes(blocks_predict::ID,
        &blocks_predict::instruction::CreateMarket { round_target, strike_bps, expiry_ts: expiry, liquidity_l: 100, p0_bps: 5_000 }.data(),
        blocks_predict::accounts::CreateMarket { creator: admin.pubkey(), feed, usdc_mint: usdc, market: pm, vault: pm_vault, creator_usdc: lp_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();

    let shares = Pubkey::find_program_address(&[blocks_predict::SHARES_SEED, pm.as_ref(), trader.pubkey().as_ref()], &blocks_predict::ID).0;
    let trade_accts = blocks_predict::accounts::Trade { owner: trader.pubkey(), market: pm, feed, vault: pm_vault, shares, user_usdc: trader_usdc,
        token_program: SPL_TOKEN, system_program: system_program::ID };
    let ix = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Buy { yes: true, amount: 20_000_000, min_shares: 20_000_000 }.data(),
        trade_accts.to_account_metas(None));
    send(&mut svm, &[ix], &trader, &[]).unwrap();
    let s: blocks_predict::UserShares = load(&svm, &shares);
    assert!(s.yes > 20_000_000, "YES at <$1 each → more than 20 shares, got {}", s.yes);
    let pmm: blocks_predict::PmMarket = load(&svm, &pm);
    assert!(pmm.d > 0.0, "buying YES raises the score");

    // sell a little back
    let ix = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Sell { yes: true, shares: 1_000_000, min_usdc: 1 }.data(),
        trade_accts.to_account_metas(None));
    send(&mut svm, &[ix], &trader, &[]).unwrap();

    // ---------- parlay: two legs on the same print (≥ +0.3% AND ≥ 0%) ----------
    // same-feed second leg (Miami ≥ 0%) → a correlated parlay must be REJECTED (audit M4)
    let pm_same = Pubkey::find_program_address(&[blocks_predict::PM_SEED, feed.as_ref(), &round_target.to_le_bytes(), &0i32.to_le_bytes()], &blocks_predict::ID).0;
    let pm_same_vault = Pubkey::find_program_address(&[blocks_predict::PM_VAULT_SEED, pm_same.as_ref()], &blocks_predict::ID).0;
    let ix = Instruction::new_with_bytes(blocks_predict::ID,
        &blocks_predict::instruction::CreateMarket { round_target, strike_bps: 0, expiry_ts: expiry, liquidity_l: 100, p0_bps: 6_000 }.data(),
        blocks_predict::accounts::CreateMarket { creator: admin.pubkey(), feed, usdc_mint: usdc, market: pm_same, vault: pm_same_vault, creator_usdc: lp_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    // NYC feed (Zillow Oct 2026 $730,098, yield 567bps) for an independent leg
    let nyc_id = feed_id("NYC-HOME");
    let nyc = Pubkey::find_program_address(&[blocks_oracle::FEED_SEED, &nyc_id], &blocks_oracle::ID).0;
    let ix = Instruction::new_with_bytes(blocks_oracle::ID,
        &blocks_oracle::instruction::InitFeed { id: nyc_id, initial_value: 730_098_000_000, initial_yield_bps: 567, max_move_bps: 500, max_age_secs: 90 * 86_400, method_hash: [0u8; 32] }.data(),
        blocks_oracle::accounts::InitFeed { admin: admin.pubkey(), council, feed: nyc, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    let pm0 = Pubkey::find_program_address(&[blocks_predict::PM_SEED, nyc.as_ref(), &1u64.to_le_bytes(), &0i32.to_le_bytes()], &blocks_predict::ID).0;
    let pm0_vault = Pubkey::find_program_address(&[blocks_predict::PM_VAULT_SEED, pm0.as_ref()], &blocks_predict::ID).0;
    let ix = Instruction::new_with_bytes(blocks_predict::ID,
        &blocks_predict::instruction::CreateMarket { round_target: 1, strike_bps: 0, expiry_ts: expiry, liquidity_l: 100, p0_bps: 6_000 }.data(),
        blocks_predict::accounts::CreateMarket { creator: admin.pubkey(), feed: nyc, usdc_mint: usdc, market: pm0, vault: pm0_vault, creator_usdc: lp_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    let pool = Pubkey::find_program_address(&[blocks_predict::PARLAY_POOL_SEED, usdc.as_ref()], &blocks_predict::ID).0;
    let pool_vault = Pubkey::find_program_address(&[blocks_predict::PARLAY_VAULT_SEED, pool.as_ref()], &blocks_predict::ID).0;
    let ix = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::InitParlayPool {}.data(),
        blocks_predict::accounts::InitParlayPool { admin: admin.pubkey(), usdc_mint: usdc, pool, vault: pool_vault,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    send(&mut svm, &[spl_token_interface::instruction::mint_to(&SPL_TOKEN, &usdc, &pool_vault, &admin.pubkey(), &[], 10_000_000_000).unwrap()], &admin, &[]).unwrap();
    {
        let bad = Pubkey::find_program_address(&[blocks_predict::PARLAY_SEED, trader.pubkey().as_ref(), &6u64.to_le_bytes()], &blocks_predict::ID).0;
        let mut metas = blocks_predict::accounts::CreateParlay { owner: trader.pubkey(), pool, vault: pool_vault, parlay: bad, user_usdc: trader_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None);
        metas.push(AccountMeta::new_readonly(pm, false));
        metas.push(AccountMeta::new_readonly(pm_same, false));
        let ix = Instruction::new_with_bytes(blocks_predict::ID,
            &blocks_predict::instruction::CreateParlay { nonce: 6, picks: vec![true, true], stake: 5_000_000 }.data(), metas);
        assert!(send(&mut svm, &[ix], &trader, &[]).is_err(), "correlated same-feed parlay must fail");
    }
    // P3: legs traded in this slot are refused, so move one slot on before pricing the parlay.
    advance(&mut svm, 0);
    let nonce = 7u64;
    let parlay = Pubkey::find_program_address(&[blocks_predict::PARLAY_SEED, trader.pubkey().as_ref(), &nonce.to_le_bytes()], &blocks_predict::ID).0;
    let mut metas = blocks_predict::accounts::CreateParlay { owner: trader.pubkey(), pool, vault: pool_vault, parlay, user_usdc: trader_usdc,
        token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None);
    metas.push(AccountMeta::new_readonly(pm, false));
    metas.push(AccountMeta::new_readonly(pm0, false));
    let ix = Instruction::new_with_bytes(blocks_predict::ID,
        &blocks_predict::instruction::CreateParlay { nonce, picks: vec![true, true], stake: 5_000_000 }.data(), metas);
    send(&mut svm, &[ix], &trader, &[]).unwrap();
    let pl: blocks_predict::Parlay = load(&svm, &parlay);
    assert!(pl.payout > 5_000_000 * 2, "two ~50/60% legs pay > 2x, got {}", pl.payout);

    // resolve before the print → must fail
    let resolve = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Resolve {}.data(),
        blocks_predict::accounts::Resolve { market: pm, feed }.to_account_metas(None));
    assert!(send(&mut svm, &[resolve.clone()], &admin, &[]).is_err());

    // Next print: +0.4% → YES
    advance(&mut svm, 11 * 86_400);
    oracle_round(&mut svm, &admin, &members, feed, 2, 480_587_692_000, 666).unwrap();
    send(&mut svm, &[resolve], &admin, &[]).unwrap();
    let pmm: blocks_predict::PmMarket = load(&svm, &pm);
    assert!(pmm.resolved && pmm.outcome_yes);

    // audit M1: trading after the print is closed
    let late = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Buy { yes: true, amount: 1_000_000, min_shares: 0 }.data(),
        blocks_predict::accounts::Trade { owner: trader.pubkey(), market: pm_same, feed, vault: pm_same_vault,
            shares: Pubkey::find_program_address(&[blocks_predict::SHARES_SEED, pm_same.as_ref(), trader.pubkey().as_ref()], &blocks_predict::ID).0,
            user_usdc: trader_usdc, token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    assert!(send(&mut svm, &[late], &trader, &[]).is_err(), "buying after the print must fail");
    // NYC next print +0.1% → leg 2 YES
    oracle_round(&mut svm, &admin, &members, nyc, 1, 730_828_000_000, 567).unwrap();
    // settle parlay (needs leg pm0 resolved too)
    let resolve0 = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Resolve {}.data(),
        blocks_predict::accounts::Resolve { market: pm0, feed: nyc }.to_account_metas(None));
    send(&mut svm, &[resolve0], &admin, &[]).unwrap();
    let before_p = token_balance(&svm, &trader_usdc);
    let mut metas = blocks_predict::accounts::SettleParlay { pool, vault: pool_vault, parlay, owner: trader.pubkey(), owner_usdc: trader_usdc, token_program: SPL_TOKEN }.to_account_metas(None);
    metas.push(AccountMeta::new_readonly(pm, false));
    metas.push(AccountMeta::new_readonly(pm0, false));
    send(&mut svm, &[Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::SettleParlay {}.data(), metas)], &admin, &[]).unwrap();
    assert_eq!(token_balance(&svm, &trader_usdc) - before_p, pl.payout, "both legs YES → parlay pays");
    assert!(svm.get_account(&parlay).map(|a| a.lamports == 0).unwrap_or(true), "settled parlay is closed (rent back to the bettor)");

    let s: blocks_predict::UserShares = load(&svm, &shares);
    let before = token_balance(&svm, &trader_usdc);
    let ix = Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Redeem {}.data(),
        blocks_predict::accounts::Redeem { owner: trader.pubkey(), market: pm, vault: pm_vault, shares, user_usdc: trader_usdc,
            token_program: SPL_TOKEN }.to_account_metas(None));
    send(&mut svm, &[ix], &trader, &[]).unwrap();
    assert_eq!(token_balance(&svm, &trader_usdc) - before, s.yes);

    // audit O1: once reveals start, a 4th member can no longer commit (no copying revealed values)
    {
        let round = 3u64;
        let sha = [7u8; 32];
        let mut subs = vec![];
        for (i, m) in members.iter().take(3).enumerate() {
            let salt = [i as u8 + 9; 32];
            let h = blocks_oracle::commitment_hash(481_000_000_000, 666, &sha, &salt, &m.pubkey());
            let sub = Pubkey::find_program_address(&[blocks_oracle::SUB_SEED, feed.as_ref(), &round.to_le_bytes(), m.pubkey().as_ref()], &blocks_oracle::ID).0;
            send(&mut svm, &[Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::Commit { round, commitment: h }.data(),
                blocks_oracle::accounts::Commit { member: m.pubkey(), council, feed, member_state: member_pda(&council, &m.pubkey()), submission: sub, system_program: system_program::ID }.to_account_metas(None))], &admin, &[m]).unwrap();
            subs.push((sub, salt, m));
        }
        advance(&mut svm, 1);
        let (sub, salt, m) = &subs[0];
        send(&mut svm, &[Instruction::new_with_bytes(blocks_oracle::ID,
            &blocks_oracle::instruction::Reveal { round, value: 481_000_000_000, yield_bps: 666, source_sha: sha, salt: *salt }.data(),
            blocks_oracle::accounts::Reveal { member: m.pubkey(), council, feed, member_state: member_pda(&council, &m.pubkey()), submission: *sub }.to_account_metas(None))], &admin, &[*m]).unwrap();
        let late = &members[3];
        let sub4 = Pubkey::find_program_address(&[blocks_oracle::SUB_SEED, feed.as_ref(), &round.to_le_bytes(), late.pubkey().as_ref()], &blocks_oracle::ID).0;
        let r = send(&mut svm, &[Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::Commit { round, commitment: [0u8; 32] }.data(),
            blocks_oracle::accounts::Commit { member: late.pubkey(), council, feed, member_state: member_pda(&council, &late.pubkey()), submission: sub4, system_program: system_program::ID }.to_account_metas(None))], &admin, &[late]);
        assert!(r.is_err(), "late commit after a reveal must fail");
        for (sub, salt, m) in subs.iter().skip(1) {
            send(&mut svm, &[Instruction::new_with_bytes(blocks_oracle::ID,
                &blocks_oracle::instruction::Reveal { round, value: 481_000_000_000, yield_bps: 666, source_sha: sha, salt: *salt }.data(),
                blocks_oracle::accounts::Reveal { member: m.pubkey(), council, feed, member_state: member_pda(&council, &m.pubkey()), submission: *sub }.to_account_metas(None))], &admin, &[*m]).unwrap();
        }
        let mut metas = blocks_oracle::accounts::Finalize { council, feed }.to_account_metas(None);
        for (sub, ..) in &subs { metas.push(AccountMeta::new_readonly(*sub, false)); }
        send(&mut svm, &[Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::Finalize { round }.data(), metas)], &admin, &[]).unwrap();
        let f: blocks_oracle::Feed = load(&svm, &feed);
        // audit O2: history keeps round 2 even after round 3 finalized
        assert_eq!(f.value_at(2), Some(480_587_692_000));
        assert_eq!(f.value_at(3), Some(481_000_000_000));
        // close_submission: members reclaim rent after finalize; the accounts disappear
        for (sub, _, m) in &subs {
            let before = svm.get_balance(&m.pubkey()).unwrap_or(0);
            send(&mut svm, &[Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::CloseSubmission {}.data(),
                blocks_oracle::accounts::CloseSubmission { member: m.pubkey(), feed, submission: *sub }.to_account_metas(None))], &admin, &[*m]).unwrap();
            assert!(svm.get_account(sub).map(|a| a.lamports == 0).unwrap_or(true), "submission must be closed");
            assert!(svm.get_balance(&m.pubkey()).unwrap_or(0) > before, "rent must return to the member");
        }
    }

    // abort_round: a round stuck after commits (lost salts) is closed by the admin and can be re-committed
    {
        let round = 4u64;
        let mut subs = vec![];
        for m in members.iter().take(3) {
            let sub = Pubkey::find_program_address(&[blocks_oracle::SUB_SEED, feed.as_ref(), &round.to_le_bytes(), m.pubkey().as_ref()], &blocks_oracle::ID).0;
            send(&mut svm, &[Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::Commit { round, commitment: [9u8; 32] }.data(),
                blocks_oracle::accounts::Commit { member: m.pubkey(), council, feed, member_state: member_pda(&council, &m.pubkey()), submission: sub, system_program: system_program::ID }.to_account_metas(None))], &admin, &[m]).unwrap();
            subs.push(sub);
        }
        // a non-admin cannot abort
        let mut bad = blocks_oracle::accounts::AbortRound { admin: members[0].pubkey(), council, feed }.to_account_metas(None);
        for sub in &subs { bad.push(AccountMeta::new(*sub, false)); }
        assert!(send(&mut svm, &[Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::AbortRound { round }.data(), bad)], &admin, &[&members[0]]).is_err());
        let mut metas = blocks_oracle::accounts::AbortRound { admin: admin.pubkey(), council, feed }.to_account_metas(None);
        for sub in &subs { metas.push(AccountMeta::new(*sub, false)); }
        send(&mut svm, &[Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::AbortRound { round }.data(), metas)], &admin, &[]).unwrap();
        let f: blocks_oracle::Feed = load(&svm, &feed);
        assert_eq!((f.commits, f.reveals, f.round), (0, 0, 3));
        for sub in &subs { assert!(svm.get_account(sub).map(|a| a.lamports == 0).unwrap_or(true)); }
        advance(&mut svm, 1);
    }

    // oracle guard: a +20% jump pauses the feed instead of applying
    oracle_round(&mut svm, &admin, &members, feed, 4, 576_000_000_000, 666).unwrap();
    let f: blocks_oracle::Feed = load(&svm, &feed);
    assert!(f.paused && f.value == 481_000_000_000);

    // set_members: only the admin can rotate the council
    let keys: Vec<Pubkey> = members.iter().map(|m| m.pubkey()).collect();
    let rot = |who: Pubkey| Instruction::new_with_bytes(blocks_oracle::ID,
        &blocks_oracle::instruction::SetMembers { members: keys.clone(), threshold: 3 }.data(),
        blocks_oracle::accounts::SetMembers { admin: who, council }.to_account_metas(None));
    assert!(send(&mut svm, &[rot(members[0].pubkey())], &admin, &[&members[0]]).is_err(), "non-admin cannot rotate the council");
    send(&mut svm, &[rot(admin.pubkey())], &admin, &[]).unwrap();

    // void_market: a print that never arrives → after expiry + 45 days every share redeems at $0.50
    let now: Clock = svm.get_sysvar();
    let (tgt, exp) = (9u64, now.unix_timestamp + 100);
    let pmv = Pubkey::find_program_address(&[blocks_predict::PM_SEED, nyc.as_ref(), &tgt.to_le_bytes(), &0i32.to_le_bytes()], &blocks_predict::ID).0;
    let pmv_vault = Pubkey::find_program_address(&[blocks_predict::PM_VAULT_SEED, pmv.as_ref()], &blocks_predict::ID).0;
    send(&mut svm, &[Instruction::new_with_bytes(blocks_predict::ID,
        &blocks_predict::instruction::CreateMarket { round_target: tgt, strike_bps: 0, expiry_ts: exp, liquidity_l: 100, p0_bps: 5_000 }.data(),
        blocks_predict::accounts::CreateMarket { creator: admin.pubkey(), feed: nyc, usdc_mint: usdc, market: pmv, vault: pmv_vault, creator_usdc: lp_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None))], &admin, &[]).unwrap();
    let vshares = Pubkey::find_program_address(&[blocks_predict::SHARES_SEED, pmv.as_ref(), trader.pubkey().as_ref()], &blocks_predict::ID).0;
    send(&mut svm, &[Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Buy { yes: true, amount: 2_000_000, min_shares: 0 }.data(),
        blocks_predict::accounts::Trade { owner: trader.pubkey(), market: pmv, feed: nyc, vault: pmv_vault, shares: vshares, user_usdc: trader_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None))], &trader, &[]).unwrap();
    let void_ix = || Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::VoidMarket {}.data(),
        blocks_predict::accounts::Resolve { market: pmv, feed: nyc }.to_account_metas(None));
    assert!(send(&mut svm, &[void_ix()], &admin, &[]).is_err(), "cannot void before expiry + grace");
    advance(&mut svm, 100 + blocks_predict::VOID_GRACE_SECS + 1);
    send(&mut svm, &[void_ix()], &admin, &[]).unwrap();
    let vs: blocks_predict::UserShares = load(&svm, &vshares);
    let before = token_balance(&svm, &trader_usdc);
    send(&mut svm, &[Instruction::new_with_bytes(blocks_predict::ID, &blocks_predict::instruction::Redeem {}.data(),
        blocks_predict::accounts::Redeem { owner: trader.pubkey(), market: pmv, vault: pmv_vault, shares: vshares, user_usdc: trader_usdc,
            token_program: SPL_TOKEN }.to_account_metas(None))], &trader, &[]).unwrap();
    assert_eq!(token_balance(&svm, &trader_usdc) - before, (vs.yes + vs.no) / 2, "voided market refunds $0.50 per share");
}
