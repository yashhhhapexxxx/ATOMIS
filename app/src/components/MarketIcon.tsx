"use client";
// Round market "logo": a filled circle with a white glyph, like token icons on exchange listings.
// Homes get a house, rents a key, real-world markets a glyph for what they track. Each city gets a
// stable colour from its id, so Miami is always the same colour across the app.
import type { Tile } from "@/lib/data";

type Glyph = "house" | "key" | "fuel" | "egg" | "car" | "bed" | "plane" | "bolt" | "crane" | "fork" | "cup" | "flag";

const BY_ID: Record<string, { g: Glyph; c: string }> = {
  "US-GAS": { g: "fuel", c: "#d97706" },
  "US-EGGS": { g: "egg", c: "#ca8a04" },
  "US-USEDCAR": { g: "car", c: "#2563eb" },
  "US-HOTEL": { g: "bed", c: "#7c3aed" },
  "US-AIRFARE": { g: "plane", c: "#0284c7" },
  "US-POWER": { g: "bolt", c: "#eab308" },
  "US-STARTS": { g: "crane", c: "#ea580c" },
  "US-DINING": { g: "fork", c: "var(--down)" },
  "US-EATOUT": { g: "cup", c: "var(--predict)" },
  "US-HOME": { g: "flag", c: "#1d4ed8" },
};

const PATHS: Record<Glyph, string> = {
  house: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5",
  key: "M14.5 9.5a4 4 0 1 1-1.2-2.8M13.3 6.7 20 13.4M17 10.4l2 2M15 12.4l1.5 1.5",
  fuel: "M5 20V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14M4 20h12M7.5 8h5M15 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V9l-3-3",
  egg: "M12 3c3.5 0 6.5 5.5 6.5 10a6.5 6.5 0 0 1-13 0C5.5 8.5 8.5 3 12 3Z",
  car: "M4 16V12l2-5h12l2 5v4M4 16h16M4 16v2.5M20 16v2.5M7.5 13.5h.01M16.5 13.5h.01",
  bed: "M3 19V6M3 12h18v7M21 15H3M7.5 12V9.5h5a3 3 0 0 1 3 2.5",
  plane: "M10.5 13.5 4 11l1.5-1.5 7 1L17 6a2 2 0 0 1 3 3l-4.5 4.5 1 7L15 22l-2.5-6.5L9 19v2l-1.5 1L6 18l-4-1.5L3 15h2l3.5-3.5",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z",
  crane: "M6 21V4h2v17M3 21h8M8 4h12l-3 3M8 7h9M17 7v5M15.5 12h3v2.5h-3z",
  fork: "M7 3v8a2 2 0 0 0 2 2v8M7 3v5M11 3v8a2 2 0 0 1-2 2M17 21V3c-2 1-3 3.5-3 7h3",
  cup: "M5 8h12v5a6 6 0 0 1-12 0V8ZM17 9.5h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2M11 2v3M14 3v2",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
};

function cityHue(id: string) {
  let h = 0;
  for (const ch of id.replace(/-(HOME|RENT)$/, "")) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export default function MarketIcon({ t, size = 36 }: { t: Tile; size?: number }) {
  const fixed = BY_ID[t.id];
  const glyph: Glyph = fixed?.g ?? (t.kind === "rent" ? "key" : "house");
  const hue = cityHue(t.id);
  const bg = fixed?.c ?? `hsl(${hue} 55% ${t.kind === "rent" ? 34 : 40}%)`;
  return (
    <span className="relative grid shrink-0 place-items-center rounded-full shadow-[inset_0_0_0_1.5px_rgba(255,255,255,.35)]"
      style={{ width: size, height: size, background: `radial-gradient(circle at 30% 25%, color-mix(in srgb, ${bg} 70%, white), ${bg} 70%)` }} aria-hidden>
      <svg viewBox="0 0 24 24" width={size * 0.56} height={size * 0.56} fill="none" stroke="white" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        <path d={PATHS[glyph]} />
      </svg>
    </span>
  );
}
