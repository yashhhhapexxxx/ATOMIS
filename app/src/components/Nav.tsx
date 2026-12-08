"use client";
// Top bar: menu icon, logo, theme switch, wallet. Everything else lives inside the menu card.
// Menu motion combines two references: the black pill that grows down into a card with a blurred
// "Menu" -> "Close" swap, and the large card whose photo cross-fades as you hover each link while
// the other links dim. Only opacity, transform and clip-path animate, so it stays on the compositor.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion, type Transition } from "framer-motion";
import { ArrowUpRight, GithubLogo } from "@phosphor-icons/react";
import { CLUSTER } from "@/chain";
import { useChain } from "@/lib/data";
import Faucet from "./Faucet";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";

const ConnectWallet = dynamic(() => import("@/components/ConnectWallet"), { ssr: false });

type Item = { href: string; label: string; note: string; img: string };
const GROUPS: { title: string; items: Item[] }[] = [
  { title: "Trade", items: [
    { href: "/markets", label: "Markets", note: "Go long or short on city home prices", img: "/menu/markets.jpg" },
    { href: "/predict", label: "Predict", note: "Call the next price print, yes or no", img: "/menu/predict.jpg" },
    { href: "/portfolio", label: "Portfolio", note: "Your positions, rent earned and P&L", img: "/menu/portfolio.jpg" },
  ] },
  { title: "Earn and protect", items: [
    { href: "/earn", label: "Earn", note: "Supply the vault, collect trading fees", img: "/menu/earn.jpg" },
    { href: "/shield", label: "Shield", note: "Hedge the home you already own", img: "/menu/shield.jpg" },
  ] },
  { title: "Trust", items: [
    { href: "/council", label: "Oracle", note: "Where every price comes from", img: "/menu/oracle.jpg" },
    { href: "/numbers", label: "Research", note: "The data behind each city index", img: "/menu/research.jpg" },
  ] },
];
const ALL = GROUPS.flatMap((g) => g.items);

const EASE = [0.32, 0.72, 0, 1] as const;          // long, soft settle
const CARD: Transition = { duration: 0.6, ease: EASE };
const swap = { initial: { opacity: 0, y: 6, filter: "blur(4px)" }, animate: { opacity: 1, y: 0, filter: "blur(0px)" }, exit: { opacity: 0, y: -6, filter: "blur(4px)" } };

// Text roll (from the menu reference): the word slides up letter by letter and an accent copy
// rolls in from below. Pure CSS transforms with a per-letter delay.
function Roll({ text }: { text: string }) {
  const row = (cls: string) => (
    <span className={cls} aria-hidden="true">
      {[...text].map((c, i) => <span key={i} style={{ transitionDelay: `${i * 16}ms` }}>{c === " " ? " " : c}</span>)}
    </span>
  );
  return <span className="roll">{row("roll-a")}{row("roll-b")}</span>;
}

// Menu preview = the real page, live. Each page loads in a scaled-down desktop-width iframe the first
// time it is shown, so the preview is always the current build, never a stale screenshot. The saved
// image sits underneath only until the page has loaded.
const VIEW_W = 1440;
function LivePreviews({ items, shown }: { items: Item[]; shown: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0); // 0 = hidden (phone layout): load nothing
  const [seen, setSeen] = useState<string[]>([]);
  const [ready, setReady] = useState<string[]>([]);
  if (!seen.includes(shown)) setSeen([...seen, shown]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / VIEW_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="menu-live">
      {items.map((it) => {
        const on = shown === it.href;
        return (
          <div key={it.href} className={`menu-frame ${on ? "is-on" : ""}`}>
            <img src={it.img} alt="" />
            {scale > 0 && seen.includes(it.href) && (
              <iframe src={it.href} title="" tabIndex={-1} scrolling="no" aria-hidden="true" onLoad={() => setReady((r) => [...r, it.href])}
                className={ready.includes(it.href) ? "is-ready" : ""}
                style={{ width: VIEW_W, height: `${100 / scale}%`, transform: `scale(${scale})` }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function Nav() {
  const path = usePathname();
  const chain = useChain();
  const [open, setOpen] = useState(false);
  const current = ALL.find((i) => path.startsWith(i.href)) ?? ALL[0];
  const [hover, setHover] = useState<Item | null>(null);
  const shown = hover ?? current;
  const btn = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);

  function close(returnFocus = true) {
    setOpen(false);
    setHover(null);
    if (returnFocus) btn.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!card.current?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    addEventListener("keydown", onKey);
    addEventListener("pointerdown", onDown);
    card.current?.focus({ preventScroll: true }); // focus the dialog, not a link, so no ring flashes on open
    return () => { removeEventListener("keydown", onKey); removeEventListener("pointerdown", onDown); };
  }, [open]);

  let n = 0; // running index for the stagger
  return (
    <header className="nav">
      <div className="nav-in">
        <button ref={btn} type="button" className={`menu-btn ${open ? "is-open" : ""}`} aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open} aria-controls="site-menu" onClick={() => (open ? close() : setOpen(true))}>
          <span className="menu-icon" aria-hidden="true"><i /><i /></span>
        </button>
        <Link href="/" className="nav-brand" aria-label="Atomis home">
          <Logo size={20} />
          <span className="serif">Atomis</span>
        </Link>

        <div className="nav-right">
          <ThemeToggle />
          <ConnectWallet />
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <>
            <motion.div key="scrim" className="menu-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }} />
            <motion.div key="card" ref={card} id="site-menu" className="menu-card" tabIndex={-1} role="dialog" aria-label="Site menu"
              initial={{ clipPath: "inset(0 0 100% 0 round 16px)", y: -8 }}
              animate={{ clipPath: "inset(0 0 0% 0 round 16px)", y: 0 }}
              exit={{ clipPath: "inset(0 0 100% 0 round 16px)", y: -8, transition: { duration: 0.45, ease: EASE, delay: 0.05 } }}
              transition={CARD}>
              <nav className="menu-list" aria-label="Main" onPointerLeave={() => setHover(null)}>
                {GROUPS.map((g) => (
                  <div key={g.title} className="menu-group">
                    <motion.p className="menu-group-title" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.55, ease: EASE, delay: 0.1 + n * 0.03 }}>{g.title}</motion.p>
                    <ul>
                      {g.items.map((it) => {
                        const i = n++;
                        const on = shown.href === it.href;
                        const here = path.startsWith(it.href);
                        return (
                          <motion.li key={it.href} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.15 } }}
                            transition={{ duration: 0.55, ease: EASE, delay: 0.14 + i * 0.035 }}>
                            <Link href={it.href} onClick={() => close(false)} onPointerEnter={() => setHover(it)} onFocus={() => setHover(it)}
                              className={`menu-link ${on ? "is-on" : ""}`} aria-current={here ? "page" : undefined} aria-label={it.label}>
                              <Roll text={it.label} />
                            </Link>
                          </motion.li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </nav>

              <div className="menu-media" aria-hidden="true">
                <LivePreviews items={ALL} shown={shown.href} />
                <div className="menu-caption">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.p key={shown.href} {...swap} transition={{ duration: 0.35, ease: EASE }}>{shown.note}</motion.p>
                  </AnimatePresence>
                </div>
              </div>

              <motion.div className="menu-foot" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, delay: 0.35 }}>
                <span className="menu-net" title="Solana cluster this app reads from">
                  <span className={`h-2 w-2 rounded-full ${chain.isSuccess ? "bg-up" : chain.isError ? "bg-down" : "bg-gold"}`} />
                  {CLUSTER}
                </span>
                <Faucet />
                <a href="https://github.com/yashhhhapexxxx/ATOMIS" target="_blank" rel="noreferrer" className="menu-ext">
                  <GithubLogo size={16} weight="regular" /> Source code <ArrowUpRight size={12} />
                </a>
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  );
}
