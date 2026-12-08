"use client";
// Market probability history, built from the chain: the program emits MarketCreated (opening p0) and
// Traded (post-trade price_yes_bps) events. We list the market's signatures, read each transaction's
// logs, and decode the events emitted by the predict program. No program change is needed.
import { useQuery } from "@tanstack/react-query";
import { connection, programs, PublicKey } from "@/chain";
import { poll } from "@/lib/poll";

export interface HistPoint { t: number; p: number }
export interface PmHistory { opening: HistPoint | null; trades: HistPoint[] }

const MAX_TXS = 500;
const CHUNK = 25;
const PREDICT = () => programs().predict;

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Decode the events the predict program emitted in one transaction (tracks the invoke stack so only its own logs count). */
function eventsOf(logs: string[], programId: string, coder: any): { name: string; data: any }[] {
  const out: { name: string; data: any }[] = [];
  const stack: string[] = [];
  for (const line of logs) {
    const inv = line.match(/^Program (\S+) invoke \[\d+\]$/);
    if (inv) { stack.push(inv[1]); continue; }
    if (/^Program \S+ (success|failed)/.test(line)) { stack.pop(); continue; }
    if (line.startsWith("Program data: ") && stack[stack.length - 1] === programId) {
      try { const ev = coder.events.decode(line.slice("Program data: ".length)); if (ev) out.push(ev); } catch { /* not a predict event */ }
    }
  }
  return out;
}

/** Field read that tolerates both the camelCase names Anchor decodes to and the snake_case names in the raw IDL. */
const field = (d: any, camel: string, snake: string) => Number(d?.[camel] ?? d?.[snake]);

export async function fetchPmHistory(marketKey: string): Promise<PmHistory> {
  const predict = PREDICT();
  const key = new PublicKey(marketKey);
  const sigs = (await connection.getSignaturesForAddress(key, { limit: MAX_TXS })).filter((s) => !s.err && s.blockTime);
  sigs.reverse(); // oldest first
  const programId = predict.programId.toBase58();
  let opening: HistPoint | null = null;
  const trades: HistPoint[] = [];
  for (let i = 0; i < sigs.length; i += CHUNK) {
    const batch = sigs.slice(i, i + CHUNK);
    // one failed RPC read must not blank the whole chart: that transaction is skipped
    const txs = await Promise.all(batch.map((s) => connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null)));
    txs.forEach((tx, j) => {
      const t = batch[j].blockTime!;
      if (!tx?.meta?.logMessages) return;
      for (const ev of eventsOf(tx.meta.logMessages, programId, predict.coder)) {
        if (ev.data?.market?.toBase58?.() !== marketKey) continue;
        const name = String(ev.name).toLowerCase();
        if (name === "marketcreated" && !opening) {
          const p = field(ev.data, "p0Bps", "p0_bps") / 10_000;
          if (Number.isFinite(p)) opening = { t, p };
        }
        if (name === "traded") {
          const p = field(ev.data, "priceYesBps", "price_yes_bps") / 10_000;
          if (Number.isFinite(p)) trades.push({ t, p });
        }
      }
    });
  }
  return { opening, trades };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Trade history for one market, refetched every 30s and cached per market. */
export const usePmHistory = (marketKey: string | undefined) => useQuery({
  queryKey: ["pm-history", marketKey],
  enabled: !!marketKey,
  refetchInterval: poll(30_000),
  retry: 1,
  queryFn: () => fetchPmHistory(marketKey!),
});
