"use client";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { ComputeBudgetProgram, PublicKey, SystemProgram } from "@solana/web3.js";
import { useMemo } from "react";
import { programs } from "@/chain";
import { useConfig } from "./data";
import { poll } from "@/lib/poll";

export const cuIx = () => ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 });
export const TOKEN = TOKEN_PROGRAM_ID;
export const SYS = SystemProgram.programId;

/** Programs bound to the connected wallet + the user's demo-USDC account. */
export function useSigner() {
  const wallet = useAnchorWallet();
  const cfg = useConfig();
  return useMemo(() => {
    if (!wallet) return null;
    const mint = cfg.data?.usdcMint ? new PublicKey(cfg.data.usdcMint) : null;
    return {
      wallet, owner: wallet.publicKey, mint,
      usdcAta: mint ? getAssociatedTokenAddressSync(mint, wallet.publicKey) : null,
      p: programs(wallet),
    };
  }, [wallet, cfg.data]);
}

export function useUsdcBalance() {
  const s = useSigner();
  const { connection } = useConnection();
  return useQuery({
    queryKey: ["wallet", "usdc", s?.owner.toBase58()],
    enabled: !!s?.usdcAta,
    refetchInterval: poll(15_000),
    queryFn: async () => {
      const b = await connection.getTokenAccountBalance(s!.usdcAta!).catch(() => null);
      return b ? Number(b.value.uiAmount ?? 0) : 0;
    },
  });
}

/** Invalidate everything that a confirmed transaction may have changed. */
export function useRefresh() {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ["chain"] }); qc.invalidateQueries({ queryKey: ["wallet"] }); qc.invalidateQueries({ queryKey: ["pm"] }); };
}
