"use client";
// Route-change loader. After a link click, the brick loader covers the page only if the next screen
// is not ready within 150 ms (instant, prefetched pages never flash it). Once shown it stays at least
// 700 ms, so it reads as a deliberate beat rather than a flicker, then fades out as the page fades in.
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import BrickLoader from "./BrickLoader";

const DELAY = 150, MIN_SHOWN = 700, GIVE_UP = 10000;

export default function NavLoader() {
  const path = usePathname();
  const [show, setShow] = useState(false);
  const t = useRef<{ delay?: number; hide?: number; giveUp?: number; shownAt: number; pending: boolean }>({ shownAt: 0, pending: false });

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return; // same page: no loader
      const s = t.current;
      s.pending = true;
      clearTimeout(s.delay); clearTimeout(s.hide); clearTimeout(s.giveUp);
      s.delay = window.setTimeout(() => { if (s.pending) { s.shownAt = performance.now(); setShow(true); } }, DELAY);
      s.giveUp = window.setTimeout(() => { s.pending = false; setShow(false); }, GIVE_UP);
    }
    // capture phase: Next <Link> calls preventDefault during bubbling, before a normal listener sees it
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // the new route has rendered
  useEffect(() => {
    const s = t.current;
    if (!s.pending) return;
    s.pending = false;
    clearTimeout(s.delay); clearTimeout(s.giveUp);
    const left = s.shownAt ? Math.max(0, MIN_SHOWN - (performance.now() - s.shownAt)) : 0;
    s.hide = window.setTimeout(() => { s.shownAt = 0; setShow(false); }, left);
  }, [path]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div className="nav-loader" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}>
          <BrickLoader />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
