"use client";
// Gold headline accent: React Bits ShinyText in the homepage gold.
import ShinyText from "@/components/reactbits/ShinyText";

export default function GoldShine({ children }: { children: string }) {
  return <ShinyText text={children} color="#af8e5b" shineColor="#f6dfa8" speed={3} />;
}
