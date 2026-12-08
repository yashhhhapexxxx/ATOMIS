"use client";
// Light/dark switch: three waves (brass, pixel checker, ink) roll out from the button, then the
// new theme follows as the fourth (studied from bfcm.shopify.com's reveal, redrawn in Atomis colours).
import { useRef, useSyncExternalStore } from "react";

type Theme = "light" | "dark";
const KEY = "atomis-theme";
const WAVE = 1000;                        // ms for one wave to cross the screen
const GAP = 110;                          // ms between waves; the new theme is the 4th
const EASE = "cubic-bezier(.65,0,.25,1)"; // gentle start and landing, no snap

function apply(t: Theme) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(KEY, t); } catch {}
}

function readTheme(): Theme { return document.documentElement.dataset.theme === "dark" ? "dark" : "light"; }
function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
}

export default function ThemeToggle() {
  // Theme lives on <html data-theme>; subscribe to it so the label stays in sync.
  const theme = useSyncExternalStore(subscribe, readTheme, () => "light" as Theme);
  const btn = useRef<HTMLButtonElement>(null);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!doc.startViewTransition || reduce) { apply(next); return; }

    const r = btn.current!.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 4;

    // Wave overlay is its own view-transition layer above old and new pages.
    const rings = document.createElement("div");
    rings.className = "theme-rings";
    rings.style.setProperty("--x", `${x}px`);
    rings.style.setProperty("--y", `${y}px`);
    rings.innerHTML = `<i class="w1"></i><i class="w2"></i><i class="w3"></i>`;

    const vt = doc.startViewTransition(() => { apply(next); document.body.appendChild(rings); });
    vt.ready.then(() => {
      const base = { duration: WAVE, easing: EASE, fill: "both" as const };
      ["--r1", "--r2", "--r3", "--r4"].forEach((prop, i) =>
        rings.animate({ [prop]: ["0px", `${end}px`] } as unknown as Keyframe[], { ...base, delay: i * GAP }));
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
        { ...base, delay: 3 * GAP, pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => {}); // skipped transition (e.g. tab hidden): the theme still switches
    vt.finished.catch(() => {}).finally(() => rings.remove());
  }

  const dark = theme === "dark";
  return (
    <button ref={btn} type="button" onClick={toggle} className="theme-toggle"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" fill="none" strokeWidth="2" />
        <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" />
      </svg>
    </button>
  );
}
