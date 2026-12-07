/**
 * Shared types for the homepage content that is served by the backend
 * (`/api/site-content`) and rendered by the server components.
 *
 * The page never hardcodes the headline or the hero copy: it reads this
 * shape, so copy can be changed without shipping a new build.
 */

export interface NavItem {
  label: string
  href: string
}

export interface Cta {
  label: string
  href: string
}

export interface HeroContent {
  /** First line of the hero headline, e.g. "Explainable Returns". */
  headline: string
  /** Second line of the hero headline, e.g. "in Real-time". */
  headlineAccent: string
  subtitle: string
  primaryCta: Cta
  secondaryCta: Cta | null
  /** Large mark that composes in after the video has been scrubbed. */
  brandMark: string
  scrollHint: string
  videoSrc: string
  skylineSrc: string
  /** Seconds into the video where the scrub starts (skip an intro if needed). */
  videoStart: number
  /** Input scroll distance (px) used to scrub the full video. */
  scrubDistance: number
}

export interface SiteContent {
  brand: {
    name: string
    href: string
  }
  nav: NavItem[]
  navCta: Cta | null
  hero: HeroContent
  updatedAt: string
}
