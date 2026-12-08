import { Suspense } from "react";
import Nav from "@/components/Nav";
import SiteFooter from "@/components/SiteFooter";
import { APP_THEME, Ticker } from "@/components/kit";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col" style={APP_THEME}>
      <Suspense fallback={<div className="h-[72px] border-b border-line" />}>
        <Nav />
      </Suspense>
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-8 min-h-[calc(100svh-72px)] bg-bg">{children}</main>
      <SiteFooter bottomGap={48} />
      <Ticker />
    </div>
  );
}
