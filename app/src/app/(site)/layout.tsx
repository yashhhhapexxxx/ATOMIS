import { Suspense } from "react";
import Nav from "@/components/Nav";
import SiteFooter from "@/components/SiteFooter";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<div className="h-[72px] border-b border-line bg-bg" />}>
        <Nav />
      </Suspense>
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-8">{children}</main>
      <SiteFooter />
    </>
  );
}
