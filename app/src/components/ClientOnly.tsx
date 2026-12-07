"use client";
// Renders children only in the browser. For wallet- and clock-dependent UI, the server cannot know the
// same values the browser will show, so the server sends the fallback and the browser draws the page.
import { useEffect, useState, type ReactNode } from "react";

export default function ClientOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <>{mounted ? children : fallback}</>;
}
