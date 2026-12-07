import type { Metadata } from "next";
import SkylineHero from "@/components/hero/SkylineHero";
import SiteFooter from "@/components/SiteFooter";
import YieldCompare from "@/components/home/YieldCompare";
import ReleaseEvents from "@/components/home/ReleaseEvents";
import MechanicsBand from "@/components/home/MechanicsBand";
import EngineDiagram from "@/components/home/EngineDiagram";
import HowItWorks from "@/components/home/HowItWorks";
import Transparency from "@/components/home/Transparency";
import ProblemCards from "@/components/home/ProblemCards";
import ClosingCta from "@/components/home/ClosingCta";
import Wordmark from "@/components/home/Wordmark";
import { getSiteContent } from "@/lib/site-content";

export async function generateMetadata(): Promise<Metadata> {
  const { hero } = await getSiteContent();
  return {
    title: `${hero.headline} ${hero.headlineAccent} · Atomis Markets`,
    description: hero.subtitle,
  };
}

export default async function HomePage() {
  const site = await getSiteContent();

  return (
    <main className="flex-1 w-full bg-bg">
      <SkylineHero
        brand={site.brand}
        navItems={[]}
        navCta={{ label: "Launch app", href: "/markets" }}
        headline={site.hero.headline}
        headlineAccent={site.hero.headlineAccent}
        subtitle={site.hero.subtitle}
        primaryCta={site.hero.primaryCta}
        secondaryCta={site.hero.secondaryCta}
        brandMark={site.hero.brandMark}
        scrollHint={site.hero.scrollHint}
        videoSrc={site.hero.videoSrc}
        skylineSrc={site.hero.skylineSrc}
        videoStart={site.hero.videoStart}
        scrubDistance={site.hero.scrubDistance}
      />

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
      <Wordmark />
    </main>
  );
}
