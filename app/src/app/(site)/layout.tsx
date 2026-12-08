import { Suspense } from "react";
import Nav from "@/components/Nav";
import ChainBanner from "@/components/ChainBanner";
import FooterAndTicker from "@/components/MarketTicker";
import SiteFooter from "@/components/SiteFooter";
import { APP_THEME } from "@/components/kit";
import LiveEvents from "@/components/LiveEvents";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col" style={APP_THEME}>
      <Suspense fallback={<div className="h-[72px] border-b border-line" />}>
        <Nav />
      </Suspense>
      <ChainBanner />
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-8 min-h-[calc(100svh-72px)] bg-bg">{children}</main>
      <Suspense fallback={<SiteFooter />}>
        <FooterAndTicker />
      </Suspense>
      <Suspense fallback={null}>
        <LiveEvents />
      </Suspense>
    </div>
  );
}
