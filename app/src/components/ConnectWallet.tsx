"use client";
// Wallet flow, one dialog with four screens (studied from a wallet-connect dialog reference):
//   choose      -> list of Solana wallets, installed ones first
//   connecting  -> Atomis mark <-> wallet icon with a moving link, waiting for approval in the wallet
//   success     -> check + halftone wash, closes itself after 3 s
//   failed      -> cancelled or errored, with "Try again"
// When connected, the button becomes an address pill with a small account menu.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useWallet, type Wallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { ArrowLeft, ArrowSquareOut, CaretRight, Check, CircleNotch, Copy, Drop, SignOut, X } from "@phosphor-icons/react";
import { CLUSTER } from "@/chain";
import HalftoneBurst from "./HalftoneBurst";
import Logo from "./Logo";

type Step = "choose" | "connecting" | "success" | "failed";
const EASE = [0.32, 0.72, 0, 1] as const;
// shown when the browser has no Solana wallet yet
const GET = [
  { name: "Phantom", url: "https://phantom.com/download", bg: "#AB9FF2" },
  { name: "Solflare", url: "https://solflare.com/download", bg: "#FC7227" },
  { name: "Backpack", url: "https://backpack.app/downloads", bg: "#E33E3F" },
];
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export default function ConnectWallet({ block = false, preview }: { block?: boolean; preview?: Step }) {
  const { wallets, wallet, publicKey, select, disconnect } = useWallet();
  // `preview` opens straight onto one screen with a stand-in wallet (design review only)
  const [open, setOpen] = useState(!!preview);
  const [step, setStep] = useState<Step>(preview ?? "choose");
  const [picked, setPicked] = useState<Wallet | null>(preview ? ({ adapter: { name: "Phantom", icon: "", url: "" } } as unknown as Wallet) : null);
  const [error, setError] = useState(preview ? "The request was cancelled in the wallet." : "");
  const [count, setCount] = useState(preview === "success" ? 30 : 3);
  const [burst, setBurst] = useState(preview === "success" ? 1 : 0);
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const mounted = typeof document !== "undefined";

  const sorted = [...wallets].sort((a, b) => Number(b.readyState === WalletReadyState.Installed) - Number(a.readyState === WalletReadyState.Installed));

  function openDialog() { setStep("choose"); setError(""); setOpen(true); }
  function closeDialog() { setOpen(false); }

  async function connectTo(w: Wallet) {
    if (w.readyState !== WalletReadyState.Installed && w.readyState !== WalletReadyState.Loadable) { window.open(w.adapter.url, "_blank", "noopener"); return; }
    setPicked(w); setStep("connecting"); setError("");
    try {
      select(w.adapter.name);
      await w.adapter.connect();
      setCount(3); setBurst((n) => n + 1); // success is the only moment that earns the wave; the screen swaps under it
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "The request was cancelled.");
      setStep("failed");
    }
  }

  // success screen counts down and closes on its own
  useEffect(() => {
    if (!open || step !== "success") return;
    const t = setTimeout(() => (count <= 1 ? setOpen(false) : setCount((c) => c - 1)), 1000);
    return () => clearTimeout(t);
  }, [open, step, count]);

  useEffect(() => {
    if (!open && !menu) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); setMenu(false); } };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, menu]);

  const pillRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const d = (e: PointerEvent) => { if (!pillRef.current?.contains(e.target as Node)) setMenu(false); };
    addEventListener("pointerdown", d);
    return () => removeEventListener("pointerdown", d);
  }, [menu]);

  const addr = publicKey?.toBase58();

  return (
    <>
      {addr ? (
        <div ref={pillRef} className={`wallet-pill-wrap ${block ? "w-full" : ""}`}>
          <button type="button" className={`wallet-pill ${block ? "w-full justify-center" : ""}`} aria-expanded={menu} onClick={() => setMenu(!menu)}>
            {wallet?.adapter.icon && <img src={wallet.adapter.icon} alt="" width={20} height={20} />}
            <span className="num">{short(addr)}</span>
          </button>
          <AnimatePresence>
            {menu && (
              <motion.div className="wallet-menu" role="menu" initial={{ opacity: 0, y: -6, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: .98 }} transition={{ duration: .25, ease: EASE }}>
                <p className="wallet-menu-label">Connected with {wallet?.adapter.name} · {CLUSTER}</p>
                <p className="wallet-menu-addr num">{short(addr)}</p>
                <button role="menuitem" onClick={() => { navigator.clipboard?.writeText(addr); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>
                  {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy address"}
                </button>
                <a role="menuitem" href={`https://explorer.solana.com/address/${addr}?cluster=${CLUSTER === "localnet" ? "custom" : CLUSTER}`} target="_blank" rel="noreferrer"><ArrowSquareOut size={16} /> View on explorer</a>
                {CLUSTER !== "mainnet" && <a role="menuitem" href="/portfolio"><Drop size={16} /> Get demo USDC</a>}
                <button role="menuitem" className="danger" onClick={() => { setMenu(false); disconnect(); }}><SignOut size={16} /> Disconnect</button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ) : (
        <button type="button" className={`wallet-connect ${block ? "w-full" : ""}`} onClick={openDialog}>Connect wallet</button>
      )}

      {mounted && createPortal(
        <AnimatePresence>
          {open && (
            <motion.div className="wallet-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .3, ease: EASE }} onPointerDown={(e) => { if (e.target === e.currentTarget) closeDialog(); }}>
              <motion.div className="wallet-dialog" role="dialog" aria-modal="true" aria-labelledby="wallet-title" layout
                initial={{ opacity: 0, y: 16, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: .98 }} transition={{ duration: .45, ease: EASE, layout: { duration: .45, ease: EASE } }}>
                <HalftoneBurst run={burst} onCovered={() => setStep("success")} />
                <div className="wallet-bar">
                  {step !== "choose" ? <button type="button" aria-label="Back" onClick={() => setStep("choose")}><ArrowLeft size={18} /></button> : <span />}
                  <button type="button" aria-label="Close" onClick={closeDialog}><X size={18} /></button>
                </div>
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div key={step} initial={{ opacity: 0, y: 8, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -8, filter: "blur(4px)" }} transition={{ duration: .35, ease: EASE }}>
                    {step === "choose" && (
                      <>
                        <div className="wallet-hero"><span className="wallet-badge"><Logo size={22} /></span></div>
                        <h2 id="wallet-title" className="wallet-title">Connect a wallet</h2>
                        <p className="wallet-sub">Choose a Solana wallet.</p>
                        <ul className="wallet-list">
                          {sorted.length === 0 && GET.map((g) => (
                            <li key={g.name}>
                              <a href={g.url} target="_blank" rel="noreferrer" className="wallet-row">
                                <span className="wallet-letter" style={{ background: g.bg }}>{g.name[0]}</span>
                                <span>{g.name}</span>
                                <span className="wallet-tag">Install</span>
                                <ArrowSquareOut size={16} />
                              </a>
                            </li>
                          ))}
                          {sorted.map((w) => {
                            const ready = w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable;
                            return (
                              <li key={w.adapter.name}>
                                <button type="button" onClick={() => connectTo(w)}>
                                  <img src={w.adapter.icon} alt="" width={24} height={24} />
                                  <span>{w.adapter.name}</span>
                                  <span className="wallet-tag">{ready ? "Detected" : "Install"}</span>
                                  {ready ? <CaretRight size={16} /> : <ArrowSquareOut size={16} />}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                        <p className="wallet-fine">Connecting never moves funds.</p>
                      </>
                    )}
                    {step !== "choose" && (
                      <>
                        <div className="wallet-hero">
                          {step === "connecting" && (
                            <div className="wallet-link">
                              <span className="wallet-badge"><Logo size={22} /></span>
                              <span className="wallet-dots" aria-hidden="true"><i /><i /><i /></span>
                              <span className="wallet-badge">{picked?.adapter.icon ? <img src={picked.adapter.icon} alt="" width={24} height={24} /> : <span className="wallet-letter" style={{ background: "#AB9FF2" }}>{picked?.adapter.name[0]}</span>}</span>
                            </div>
                          )}
                          {step === "success" && <motion.span className="wallet-state ok" initial={{ scale: .4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 18 }}><Check size={24} weight="bold" /></motion.span>}
                          {step === "failed" && <motion.span className="wallet-state bad" initial={{ scale: .4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 18 }}><X size={24} weight="bold" /></motion.span>}
                        </div>
                        <h2 id="wallet-title" className="wallet-title">
                          {step === "connecting" ? "Requesting connection" : step === "success" ? "Connected" : "Request cancelled"}
                        </h2>
                        <p className="wallet-sub" aria-live="polite">
                          {step === "connecting" && `Open ${picked?.adapter.name} and approve the connection.`}
                          {step === "success" && `You're in${addr ? ` as ${short(addr)}` : ""}. This closes on its own in ${count} s.`}
                          {step === "failed" && `${picked?.adapter.name} did not connect. ${error}`}
                        </p>
                        {step === "connecting" && <button type="button" className="wallet-cta is-wait fx-busy" disabled><CircleNotch size={16} className="spin" /> Waiting for {picked?.adapter.name}</button>}
                        {step === "success" && <button type="button" className="wallet-cta is-ok" onClick={closeDialog}><Check size={16} weight="bold" /> Start trading</button>}
                        {step === "failed" && <button type="button" className="wallet-cta is-bad" onClick={() => picked && connectTo(picked)}>Try again</button>}
                      </>
                    )}
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
