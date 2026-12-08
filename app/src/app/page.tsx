import type { Metadata } from "next";
import CloudHero from "@/components/hero/CloudHero";
import Nav from "@/components/Nav";
import SiteFooter from "@/components/SiteFooter";
import YieldCompare from "@/components/home/YieldCompare";
import ReleaseEvents from "@/components/home/ReleaseEvents";
import MechanicsBand from "@/components/home/MechanicsBand";
import EngineDiagram from "@/components/home/EngineDiagram";
import HowItWorks from "@/components/home/HowItWorks";
import Transparency from "@/components/home/Transparency";
import ProblemCards from "@/components/home/ProblemCards";
import ClosingCta from "@/components/home/ClosingCta";

export const metadata: Metadata = {
  title: "Atomis Markets: own the street without buying the building",
  description: "Trade US home prices as perpetual futures on Solana. Longs earn the city's rent while they hold. Prediction markets on every monthly data release.",
};

export default function HomePage() {

  return (
    <main className="flex-1 w-full bg-bg">
      <Nav />
      <CloudHero />

      {/* page 3: yield · page 4: every data release is an event · page 5: no market makers */}
      <ProblemCards />
      <YieldCompare />
      <EngineDiagram />
      <ReleaseEvents />
      <MechanicsBand />
      <HowItWorks />
      <Transparency />
      <ClosingCta />

      <SiteFooter />
    </main>
  );
}
