"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CLUSTER } from "@/chain";

export default function Faucet() {
  const { publicKey } = useWallet();
  const qc = useQueryClient();
  const [state, setState] = useState<"idle" | "busy" | "ok" | "err">("idle");
  const [msg, setMsg] = useState("");
  if (!publicKey || CLUSTER === "mainnet") return null;
  return (
    <button className="btn bg-panel-2 text-gold text-sm" disabled={state === "busy"} title={msg || "Get 1,000 demo USDC + SOL for fees"}
      onClick={async () => {
        setState("busy");
        const r = await fetch("/api/faucet", { method: "POST", body: JSON.stringify({ owner: publicKey.toBase58() }) });
        const j = await r.json();
        setState(r.ok ? "ok" : "err");
        setMsg(r.ok ? "1,000 demo USDC sent" : j.error);
        qc.invalidateQueries({ queryKey: ["wallet"] });
        setTimeout(() => setState("idle"), 4000);
      }}>
      {state === "busy" ? "Sending…" : state === "ok" ? "+1,000 USDC sent" : state === "err" ? "Faucet error" : "Faucet"}
    </button>
  );
}
