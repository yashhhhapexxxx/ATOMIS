//! Runtime proof that perps taker fees reach the blocks_shield royalty pool on LiteSVM:
//!   oracle council → MIAMI-HOME feed → perps market + LP → shield royalty pool →
//!   trader open/close (fees accrue) → route_royalties (permissionless) → shield pool accounting.
//! Setup helpers are copied from e2e.rs (which is left untouched).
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
    solana_sha256_hasher::hashv,
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SPL_TOKEN: Pubkey = spl_token_interface::ID;
const CB: Pubkey = anchor_lang::pubkey!("ComputeBudget111111111111111111111111111111");
/// blocks_shield program id (its declare_id!). blocks_shield is not a dev-dependency, so
/// instruction data and PDA seeds for the shield calls are encoded by hand here.
const SHIELD: Pubkey = blocks_perps::SHIELD_PROGRAM_ID;
/// Must equal blocks_perps::math::ROYALTY_EPOCH_SECS and blocks_shield::EPOCH_SECONDS.
const EPOCH_SECS: i64 = 30 * 86_400;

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
    for (sub, ..) in &subs { metas.push(AccountMeta::new_readonly(*sub, false)); }
    let ix = Instruction::new_with_bytes(blocks_oracle::ID, &blocks_oracle::instruction::Finalize { round }.data(), metas);
    send(svm, &[ix], admin, &[])
}

/// Anchor instruction discriminator for a blocks_shield instruction, by name.
fn shield_disc(name: &str) -> [u8; 8] {
    hashv(&[format!("global:{name}").as_bytes()]).to_bytes()[..8].try_into().unwrap()
}

/// Raw u64 at a byte offset (Anchor account data, 8-byte discriminator included).
fn read_u64(data: &[u8], off: usize) -> u64 {
    u64::from_le_bytes(data[off..off + 8].try_into().unwrap())
}

#[test]
fn royalty_fees_reach_shield_pool() {
    let mut svm = LiteSVM::new();
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/");
    svm.add_program(blocks_oracle::ID, &std::fs::read(format!("{dir}blocks_oracle.so")).unwrap()).unwrap();
    svm.add_program(blocks_perps::ID, &std::fs::read(format!("{dir}blocks_perps.so")).unwrap()).unwrap();
    svm.add_program(SHIELD, &std::fs::read(format!("{dir}blocks_shield.so")).unwrap()).unwrap();
    advance(&mut svm, 1_765_000_000);

    let admin = Keypair::new();
    svm.airdrop(&admin.pubkey(), 100_000_000_000).unwrap();
    let members: Vec<Keypair> = (0..5).map(|_| Keypair::new()).collect();
    for m in &members { svm.airdrop(&m.pubkey(), 1_000_000_000).unwrap(); }

    // ---------- oracle + feed ----------
    let council = Pubkey::find_program_address(&[blocks_oracle::COUNCIL_SEED], &blocks_oracle::ID).0;
    let stake_mint = Keypair::new();
    create_mint(&mut svm, &admin, &stake_mint);
    let oracle_vault = Pubkey::find_program_address(&[blocks_oracle::VAULT_SEED], &blocks_oracle::ID).0;
    let ix = Instruction::new_with_bytes(blocks_oracle::ID,
        &blocks_oracle::instruction::InitCouncil { members: members.iter().map(|k| k.pubkey()).collect(), threshold: 3 }.data(),
        blocks_oracle::accounts::InitCouncil { admin: admin.pubkey(), council, stake_mint: stake_mint.pubkey(), vault: oracle_vault,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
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
    let id = feed_id("MIAMI-HOME");
    let feed = Pubkey::find_program_address(&[blocks_oracle::FEED_SEED, &id], &blocks_oracle::ID).0;
    let ix = Instruction::new_with_bytes(blocks_oracle::ID,
        &blocks_oracle::instruction::InitFeed { id, initial_value: 478_673_000_000, initial_yield_bps: 665, max_move_bps: 500, max_age_secs: 90 * 86_400, method_hash: [0u8; 32] }.data(),
        blocks_oracle::accounts::InitFeed { admin: admin.pubkey(), council, feed, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    oracle_round(&mut svm, &admin, &members, feed, 1, 478_673_000_000, 665).unwrap();

    // ---------- perps market + LP ----------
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
        insurance_share_bps: 5000, vol_base_bps: 0, vol_k: 0, vol_min_bps: 0, vol_max_bps: 0, // zeros = defaults
    };
    let ix = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::InitMarket { params }.data(),
        blocks_perps::accounts::InitMarket { admin: admin.pubkey(), feed, usdc_mint: usdc, market, vault,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();

    let lp = Pubkey::find_program_address(&[blocks_perps::LP_SEED, market.as_ref(), admin.pubkey().as_ref()], &blocks_perps::ID).0;
    let ix = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::DepositLp { amount: 100_000_000_000 }.data(),
        blocks_perps::accounts::LpCtx { owner: admin.pubkey(), market, feed, vault, lp, user_usdc: lp_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();

    // ---------- royalty accounts: perps royalty_out + shield pool ----------
    let royalty_funder = Pubkey::find_program_address(&[blocks_perps::ROYALTY_FUNDER_SEED, market.as_ref()], &blocks_perps::ID).0;
    let royalty_out = Pubkey::find_program_address(&[blocks_perps::ROYALTY_OUT_SEED, market.as_ref()], &blocks_perps::ID).0;
    let ix = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::InitRoyaltyOut {}.data(),
        blocks_perps::accounts::InitRoyaltyOut { admin: admin.pubkey(), market, usdc_mint: usdc, royalty_funder, royalty_out,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    assert_eq!(token_balance(&svm, &royalty_out), 0);
    println!("[setup] init_royalty_out ok: royalty_out={royalty_out}");

    // shield init_royalty_pool(feed, market): payer, feed, market, usdc_mint, pool, vault, token, system
    let pool = Pubkey::find_program_address(&[b"royalty_pool", feed.as_ref()], &SHIELD).0;
    let shield_vault = Pubkey::find_program_address(&[b"royalty_vault", feed.as_ref()], &SHIELD).0;
    let data = shield_disc("init_royalty_pool").to_vec();
    let ix = Instruction { program_id: SHIELD, data, accounts: vec![
        AccountMeta::new(admin.pubkey(), true),
        AccountMeta::new_readonly(feed, false),
        AccountMeta::new_readonly(market, false),
        AccountMeta::new_readonly(usdc, false),
        AccountMeta::new(pool, false),
        AccountMeta::new(shield_vault, false),
        AccountMeta::new_readonly(SPL_TOKEN, false),
        AccountMeta::new_readonly(system_program::ID, false),
    ]};
    send(&mut svm, &[ix], &admin, &[]).unwrap();
    {
        let p = svm.get_account(&pool).unwrap().data;
        assert_eq!(&p[8..40], feed.as_ref(), "pool.feed");
        assert_eq!(&p[40..72], usdc.as_ref(), "pool.usdc_mint");
        assert_eq!(read_u64(&p, 72), 0, "pool.total_funded starts at 0");
    }
    assert_eq!(token_balance(&svm, &shield_vault), 0);
    println!("[setup] shield init_royalty_pool ok: pool={pool} vault={shield_vault}");

    // ---------- trader: $100 long at 2x, then close ----------
    let pos = Pubkey::find_program_address(&[blocks_perps::POS_SEED, market.as_ref(), trader.pubkey().as_ref(), &[1]], &blocks_perps::ID).0;
    let ix = Instruction::new_with_bytes(blocks_perps::ID,
        &blocks_perps::instruction::OpenPosition { is_long: true, collateral: 100_000_000, leverage: 2 }.data(),
        blocks_perps::accounts::OpenPosition { owner: trader.pubkey(), market, feed, vault, position: pos, owner_usdc: trader_usdc,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None));
    send(&mut svm, &[ix], &trader, &[]).unwrap();
    let fees_after_open = load::<blocks_perps::Market>(&svm, &market).fees_accrued;
    println!("[trade] after open: fees_accrued={fees_after_open}");

    let ix = Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::ClosePosition {}.data(),
        blocks_perps::accounts::ClosePosition { owner: trader.pubkey(), market, feed, vault, position: pos, owner_usdc: trader_usdc,
            token_program: SPL_TOKEN }.to_account_metas(None));
    send(&mut svm, &[ix], &trader, &[]).unwrap();

    let m: blocks_perps::Market = load(&svm, &market);
    let fees = m.fees_accrued;
    println!("[trade] after close: fees_accrued={fees}");
    assert!(fees > 0, "open + close must accrue taker fees, got {fees}");
    let expected = (fees as u128 * 2_000 / 10_000) as u64; // floor(fees × ROYALTY_SHARE_BPS / 10_000)
    println!("[trade] expected routed = floor({fees} * 2000 / 10000) = {expected}");

    // ---------- negative: a feed that is not market.feed must be rejected ----------
    let wrong_feed = Keypair::new().pubkey();
    let payer = Keypair::new();
    svm.airdrop(&payer.pubkey(), 10_000_000_000).unwrap();
    let epoch: u32 = (svm.get_sysvar::<Clock>().unix_timestamp / EPOCH_SECS) as u32;
    let epoch_totals = Pubkey::find_program_address(&[b"epoch_totals", feed.as_ref(), &epoch.to_le_bytes()], &SHIELD).0;
    // RouteRoyalties carries the shield program account itself (address-checked), so a standard client call works.
    let route_ix = |feed_key: Pubkey, epoch_totals_key: Pubkey| {
        let metas = blocks_perps::accounts::RouteRoyalties { payer: payer.pubkey(), market, vault, royalty_funder, royalty_out,
            feed: feed_key, pool, royalty_vault: shield_vault, epoch_totals: epoch_totals_key, shield_program: SHIELD,
            token_program: SPL_TOKEN, system_program: system_program::ID }.to_account_metas(None);
        Instruction::new_with_bytes(blocks_perps::ID, &blocks_perps::instruction::RouteRoyalties {}.data(), metas)
    };
    let err = send(&mut svm, &[route_ix(wrong_feed, epoch_totals)], &payer, &[]).unwrap_err();
    // feed is a typed account now: a wrong feed fails either in Anchor (AccountNotInitialized) or in the handler (BadOpacity)
    assert!(err.contains("BadOpacity") || err.contains("AccountNotInitialized") || err.contains("3012"), "wrong feed must be rejected, got: {err}");
    assert_eq!(load::<blocks_perps::Market>(&svm, &market).fees_accrued, fees, "failed route must not reset fees");
    println!("[neg] wrong feed rejected (BadOpacity)");

    // ---------- route ----------
    let vault_before = token_balance(&svm, &vault);
    send(&mut svm, &[route_ix(feed, epoch_totals)], &payer, &[]).unwrap();
    let vault_after = token_balance(&svm, &vault);
    let m: blocks_perps::Market = load(&svm, &market);
    let shield_bal = token_balance(&svm, &shield_vault);
    let pool_data = svm.get_account(&pool).unwrap().data;
    let total_funded = read_u64(&pool_data, 72);
    let et = svm.get_account(&epoch_totals).expect("EpochTotals PDA created by shield").data;
    let et_funded = read_u64(&et, 8 + 32 + 4 + 4);
    let royalty_out_after = token_balance(&svm, &royalty_out);
    println!("[route] epoch={epoch} vault {vault_before} -> {vault_after} (delta {})", vault_before - vault_after);
    println!("[route] royalty_out after={royalty_out_after} shield_vault={shield_bal} pool.total_funded={total_funded} epoch_totals.funded={et_funded}");
    println!("[route] market.fees_accrued after={}", m.fees_accrued);

    assert_eq!(royalty_out_after, 0, "royalty_out is a transit account; net balance after route must be 0");
    assert_eq!(shield_bal, expected, "shield royalty_vault equals routed amount");
    assert_eq!(total_funded, expected, "RoyaltyPool.total_funded");
    assert_eq!(et_funded, expected, "EpochTotals.funded for current epoch");
    assert_eq!(m.fees_accrued, 0, "fees reset after routing");
    assert_eq!(vault_before - vault_after, expected, "perps vault decreased by exactly the routed amount");
    println!("[pass] route moved {expected} USDC from perps vault to shield royalty_vault");

    // ---------- negative: second route with zero fees ----------
    let err = send(&mut svm, &[route_ix(feed, epoch_totals)], &payer, &[]).unwrap_err();
    assert!(err.contains("ZeroAmount"), "zero-fee route must fail with ZeroAmount, got: {err}");
    assert_eq!(token_balance(&svm, &shield_vault), expected, "failed route moves nothing");
    println!("[neg] zero-fee route rejected (ZeroAmount)");

    println!("[skip] step 6 (shield submit_data / claim): not run, requires attestor + owner proof + opacity setup; not needed to prove routing");
}
