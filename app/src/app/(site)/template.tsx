"use client";
// Each app page eases in on navigation (opacity + a small rise), so moving between pages never snaps.
import { motion } from "framer-motion";
import type { ReactNode } from "react";

export default function Template({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}>
      {children}
    </motion.div>
  );
}
