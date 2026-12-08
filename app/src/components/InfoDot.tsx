"use client";
// Small "i" button that opens a short note. Keeps secondary detail (sources, mechanics, credits) out of
// the layout until someone asks for it. Click or keyboard to open; Escape or a click outside closes.
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Info } from "@phosphor-icons/react";

export default function InfoDot({ label, children, align = "left" }: { label: string; children: React.ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const d = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("keydown", k); addEventListener("pointerdown", d);
    return () => { removeEventListener("keydown", k); removeEventListener("pointerdown", d); };
  }, [open]);
  return (
    <span ref={box} className="info-dot">
      {/* suppressHydrationWarning: password managers and form extensions add attributes to buttons after SSR */}
      <button type="button" suppressHydrationWarning aria-label={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <Info size={16} weight="bold" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.span id={id} role="note" className={`info-pop ${align === "right" ? "is-right" : ""}`}
            initial={{ opacity: 0, y: 4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}>
            {children}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
