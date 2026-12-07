// Hand admin of the oracle council and every perp market to a Squads v4 vault.
//   SQUADS_MULTISIG=<multisig PDA> [SQUADS_VAULT_INDEX=0] npx tsx src/handover.ts          dry-run
//   SQUADS_MULTISIG=<multisig PDA> HANDOVER_EXECUTE=1 npx tsx src/handover.ts               sends
// One-way: after this, set_params / set_members / unpause / init_feed must go through Squads proposals.
// Run keepers/bootstrap BEFORE handover; permissionless keeper paths (funding, liquidation, sync) are unaffected.
import { admin, loadTiles, log, oracle, pda, perps, PERP_TILES, PublicKey, connection } from "./common";

const SQUADS_V4 = new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTKS1o1M5hxx1BV");
const EXECUTE = process.env.HANDOVER_EXECUTE === "1";

export function squadsVault(multisig: PublicKey, index: number): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("multisig"), multisig.toBuffer(), Buffer.from("vault"), Buffer.from([index])], SQUADS_V4)[0];
}

async function main() {
  if (!process.env.SQUADS_MULTISIG) throw new Error("set SQUADS_MULTISIG to the Squads v4 multisig account");
  const multisig = new PublicKey(process.env.SQUADS_MULTISIG);
  const ms = await connection().getAccountInfo(multisig);
  if (!ms || !ms.owner.equals(SQUADS_V4)) throw new Error(`${multisig.toBase58()} is not a Squads v4 multisig on this cluster`);
  const vault = squadsVault(multisig, Number(process.env.SQUADS_VAULT_INDEX ?? 0));
  log(`target admin: Squads vault ${vault.toBase58()} (multisig ${multisig.toBase58()})${EXECUTE ? "" : " · dry-run"}`);

  const council: any = await oracle.account.council.fetch(pda.council());
  if (council.admin.equals(admin.publicKey)) {
    if (EXECUTE) await oracle.methods.setAdmin(vault).accountsPartial({ admin: admin.publicKey, council: pda.council() }).rpc();
    log(`council admin -> vault`);
  } else log(`council admin already ${council.admin.toBase58()}`);

  for (const t of PERP_TILES(loadTiles())) {
    const market = pda.market(pda.feed(t.id));
    const m: any = await perps.account.market.fetchNullable(market);
    if (!m) continue;
    if (!m.admin.equals(admin.publicKey)) { log(`${t.id}: admin already ${m.admin.toBase58()}`); continue; }
    if (EXECUTE) await perps.methods.setAdmin(vault).accountsPartial({ admin: admin.publicKey, market }).rpc();
    log(`${t.id}: market admin -> vault`);
  }
  log(EXECUTE ? "handover done" : "dry-run done; re-run with HANDOVER_EXECUTE=1");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
