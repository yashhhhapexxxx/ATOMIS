import type { Metadata } from "next";
import Nav from "@/components/Nav";
import SunkScene from "@/components/SunkScene";

export const metadata: Metadata = { title: "Page not found · Atomis Markets" };

export default function NotFound() {
  return (
    <div style={{ background: "var(--bg)" }}>
      <Nav />
      <SunkScene />
    </div>
  );
}
