import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import Providers from "@/components/Providers";
import SmoothScroll from "@/components/SmoothScroll";
import NavLoader from "@/components/NavLoader";

const sans = Geist({ variable: "--font-geist", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Source_Serif_4({ variable: "--font-serif4", subsets: ["latin"], axes: ["opsz"] });

export const metadata: Metadata = {
  title: "Atomis Markets: housing perps that pay rent",
  description: "Trade 200 US housing markets on Solana. Longs earn the real rental yield. Prediction markets on every monthly print. Owners hedge in one click.",
};

// Sets the saved theme before first paint so the page never flashes the wrong colours.
const themeInit = `try{var t=localStorage.getItem('atomis-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${mono.variable} ${serif.variable} h-full antialiased`}>
      <head><script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
      <body className="min-h-full flex flex-col">
        <SmoothScroll />
        <Providers>{children}<Suspense fallback={null}><NavLoader /></Suspense></Providers>
      </body>
    </html>
  );
}
