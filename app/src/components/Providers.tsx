"use client";
import { Buffer } from "buffer";
if (typeof window !== "undefined") (window as unknown as { Buffer: typeof Buffer }).Buffer ??= Buffer;

// A wallet cancel is not an error: the wallet adapter logs it, and our forms already show
// "You cancelled the transaction in your wallet." Keep it out of the console and the dev error overlay.
if (typeof window !== "undefined") {
  const logError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const text = args.map((a) => (a instanceof Error ? `${a.name} ${a.message}` : String(a))).join(" ");
    if (/WalletSignTransactionError|WalletSendTransactionError/.test(text) && /User rejected|rejected the request/i.test(text)) return;
    logError(...args);
  };
}

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { useState, type ReactNode } from "react";
import { RPC_URL } from "@/chain";

export default function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } }));
  // Wallets are discovered through the Wallet Standard (Solflare, Phantom, Backpack…): no adapter list needed.
  return (
    <QueryClientProvider client={qc}>
      <ConnectionProvider endpoint={RPC_URL}>
        <WalletProvider wallets={[]} autoConnect>
          <WalletModalProvider>{children}</WalletModalProvider>
        </WalletProvider>
      </ConnectionProvider>
    </QueryClientProvider>
  );
}
