"use client";
// Result history for one wallet, decoded from its transactions. Buys and sells give the cost of each market,
// Redeemed gives the payout (a keeper can pay it out with no click), and ParlayCreated / ParlaySettled give
// parlay stakes and payouts. Nothing is stored off-chain: it is all read from the RPC every 30 s.
import { useQuery } from "@tanstack/react-query";
import { BorshCoder, EventParser, type Idl } from "@anchor-lang/core";
import { connection, fx, PROGRAM_IDS, pda, programs, PublicKey } from "@/chain";
import predictIdl from "@/chain/idl/blocks_predict.json";
import { poll } from "@/lib/poll";

export interface ResultRow {
  key: string;
  kind: "market" | "parlay";
  /** market pubkey (markets only) */
  market?: string;
  side: string;
  cost: number;
  payout: number;
  pnl: number;
  status: "won" | "lost" | "void";
  /** won or voided but the keeper has not paid it out yet: payout is the amount owed */
  paying: boolean;
  ts: number;
}

const MAX_TXS = 200;
const CHUNK = 25;

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function fetchResults(owner: PublicKey): Promise<ResultRow[]> {
  const coder = new BorshCoder(predictIdl as Idl);
  const parser = new EventParser(PROGRAM_IDS.predict, coder);
  const me = owner.toBase58();
  const sigs = (await connection.getSignaturesForAddress(owner, { limit: MAX_TXS })).filter((s) => !s.err && s.blockTime);

  const markets = new Map<string, { cost: number; yes: number; no: number; payout: number; redeemed: boolean; ts: number }>();
  const parlays = new Map<string, { stake: number; ts: number }>();
  const settled = new Map<string, { won: boolean; payout: number }>();

  for (let i = 0; i < sigs.length; i += CHUNK) {
    const batch = sigs.slice(i, i + CHUNK);
    // one failed read must not blank the list: that transaction is skipped
    const txs = await Promise.all(batch.map((s) => connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null)));
    txs.forEach((tx, j) => {
      const ts = batch[j].blockTime!;
      if (!tx?.meta?.logMessages) return;
      for (const ev of parser.parseLogs(tx.meta.logMessages) as Iterable<any>) {
        const d = ev.data, name = String(ev.name).toLowerCase();
        const mine = d?.owner?.toBase58?.() === me;
        if (name === "traded" && mine) {
          const k = d.market.toBase58();
          const m = markets.get(k) ?? { cost: 0, yes: 0, no: 0, payout: 0, redeemed: false, ts };
          const usdc = fx(d.usdc), shares = fx(d.shares);
          if (d.buy) { m.cost += usdc; if (d.yes) m.yes += shares; else m.no += shares; }
          else { m.cost -= usdc; if (d.yes) m.yes -= shares; else m.no -= shares; }
          m.ts = Math.max(m.ts, ts);
          markets.set(k, m);
        }
        if (name === "redeemed" && mine) {
          const k = d.market.toBase58();
          const m = markets.get(k) ?? { cost: 0, yes: 0, no: 0, payout: 0, redeemed: false, ts };
          m.payout += fx(d.payout); m.redeemed = true; m.ts = Math.max(m.ts, ts);
          markets.set(k, m);
        }
        if (name === "parlaycreated" && mine) parlays.set(d.parlay.toBase58(), { stake: fx(d.stake), ts });
        if (name === "parlaysettled") settled.set(d.parlay.toBase58(), { won: !!d.won, payout: fx(d.payout) });
      }
    });
  }

  const rows: ResultRow[] = [];

  // markets: only resolved ones (open positions stay in Predictions)
  const keys = [...markets.keys()];
  const pms: any[] = keys.length ? await programs().predict.account.pmMarket.fetchMultiple(keys.map((k) => new PublicKey(k))) : [];
  for (let i = 0; i < keys.length; i++) {
    const pm = pms[i];
    if (!pm || !pm.resolved) continue;
    const m = markets.get(keys[i])!;
    const voided = !!pm.voided;
    const side = m.yes > 0 && m.no > 0 ? "YES + NO" : m.no > 0 ? "NO" : "YES";
    if (m.redeemed) {
      const status = voided ? "void" : m.payout > 0 ? "won" : "lost";
      rows.push({ key: keys[i], kind: "market", market: keys[i], side, cost: m.cost, payout: m.payout, pnl: m.payout - m.cost, status, paying: false, ts: m.ts });
      continue;
    }
    // not paid yet: the wallet's open shares decide whether it is owed money
    const held: any = await programs().predict.account.userShares.fetchNullable(pda.shares(new PublicKey(keys[i]), owner));
    if (!held) continue;
    const hy = fx(held.yes), hn = fx(held.no);
    const owed = voided ? (hy + hn) / 2 : pm.outcomeYes ? hy : hn;
    if (owed > 0) {
      rows.push({ key: keys[i], kind: "market", market: keys[i], side, cost: m.cost, payout: owed, pnl: owed - m.cost, status: voided ? "void" : "won", paying: true, ts: m.ts });
    } else {
      rows.push({ key: keys[i], kind: "market", market: keys[i], side, cost: m.cost, payout: 0, pnl: -m.cost, status: "lost", paying: false, ts: m.ts });
    }
  }

  // parlays: once settled by the keeper (or by the owner)
  for (const [k, p] of parlays) {
    const s = settled.get(k);
    if (!s) continue;
    const voided = !s.won && s.payout === p.stake && p.stake > 0;
    rows.push({ key: k, kind: "parlay", side: "Parlay", cost: p.stake, payout: s.payout, pnl: s.payout - p.stake,
      status: voided ? "void" : s.won ? "won" : "lost", paying: false, ts: p.ts });
  }
  return rows.sort((a, b) => b.ts - a.ts);
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Result rows for the connected wallet, refetched every 30s. Shared by Portfolio and the live toasts. */
export const useResults = (owner?: PublicKey) => useQuery({
  queryKey: ["wallet", "results", owner?.toBase58()],
  enabled: !!owner,
  refetchInterval: poll(30_000),
  retry: 1,
  queryFn: () => fetchResults(owner!),
});

/** Realized P&L: settled rows only (paying-out rows are not realized yet). */
export const realizedPnl = (rows: ResultRow[] | undefined) => (rows ?? []).filter((r) => !r.paying).reduce((x, r) => x + r.pnl, 0);
