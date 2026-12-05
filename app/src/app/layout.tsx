import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Providers from "@/components/Providers";
import Nav from "@/components/Nav";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "BLOCKS: housing perps that pay rent",
  description: "Trade 200 US housing markets on Solana. Longs earn the real rental yield. Prediction markets on every monthly print. Owners hedge in one click.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <Providers>
          <Nav />
          <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 py-6">{children}</main>
          <footer className="text-xs text-muted border-t border-line px-6 py-4 text-center">
            Data: Zillow Research (ZHVI, ZORI) · Realtor.com® Economic Research · FHFA HPI · S&amp;P CoreLogic Case-Shiller via FRED · Inside Airbnb (CC BY 4.0).
            Every value on chain carries the sha256 of its source file. Demo USDC on devnet/localnet; bots and REPLAY are labelled.
          </footer>
        </Providers>
      </body>
    </html>
  );
}
