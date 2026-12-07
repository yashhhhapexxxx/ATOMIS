import fs from "node:fs/promises"
import path from "node:path"
import { cacheLife, cacheTag, revalidateTag } from "next/cache"
import type { Cta, NavItem, SiteContent } from "./site-content-types"

/**
 * The content file is the backend's source of truth for homepage copy.
 * Edit it directly, or PUT to /api/site-content with CONTENT_ADMIN_TOKEN.
 *
 * Keeping it outside `public/` means the page can read fresh copy on the
 * server and revalidate it by tag after an edit.
 */
const CONTENT_FILE = path.join(process.cwd(), "content", "site.json")

export const DEFAULT_SITE_CONTENT: SiteContent = {
  brand: { name: "Atomis Markets", href: "/" },
  nav: [
    { label: "Products", href: "/overview" },
    { label: "Perps", href: "/perps" },
    { label: "Predictions", href: "/events" },
    { label: "Research", href: "/numbers" },
  ],
  navCta: { label: "Launch app", href: "/perps" },
  hero: {
    headline: "Explainable Returns",
    headlineAccent: "in Real-time",
    subtitle:
      "At Atomis, we build institutional-grade housing-market tooling for onchain assets, bringing accessibility to a new generation of yield. We help you understand what you're investing in, why you're making or losing money, and how to get your cash back.",
    primaryCta: { label: "Request a demo", href: "/perps" },
    secondaryCta: { label: "Explore the market", href: "/overview" },
    brandMark: "ATOMIS",
    scrollHint: "SCROLL",
    videoSrc:
      "/hero/skyline-scrub.mp4",
    skylineSrc:
      "/hero/skyline-cutout.webp",
    videoStart: 0,
    scrubDistance: 3200,
  },
  updatedAt: new Date(0).toISOString(),
}

const text = (value: unknown, fallback: string) =>
  typeof value === "string" && value.trim() ? value.trim() : fallback

const cta = (value: unknown, fallback: Cta | null): Cta | null => {
  if (value === null) return null
  if (!value || typeof value !== "object") return fallback
  const candidate = value as Partial<Cta>
  return {
    label: text(candidate.label, fallback?.label ?? "Learn more"),
    href: text(candidate.href, fallback?.href ?? "/"),
  }
}

const nav = (value: unknown): NavItem[] => {
  if (!Array.isArray(value)) return DEFAULT_SITE_CONTENT.nav
  const items = value
    .filter((item): item is Partial<NavItem> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      label: text(item.label, "Untitled"),
      href: text(item.href, "/"),
    }))
    .filter((item) => item.href.startsWith("/"))
    .slice(0, 8)
  return items.length ? items : DEFAULT_SITE_CONTENT.nav
}

/** Accept partial/legacy content without letting a bad edit break the page. */
export function normalizeSiteContent(input: unknown): SiteContent {
  const value = (input ?? {}) as Partial<SiteContent>
  const hero = (value.hero ?? {}) as Partial<SiteContent["hero"]>
  const fallback = DEFAULT_SITE_CONTENT.hero
  const brand = (value.brand ?? {}) as Partial<SiteContent["brand"]>

  return {
    brand: {
      name: text(brand.name, DEFAULT_SITE_CONTENT.brand.name),
      href: text(brand.href, DEFAULT_SITE_CONTENT.brand.href),
    },
    nav: nav(value.nav),
    navCta: cta(value.navCta, DEFAULT_SITE_CONTENT.navCta),
    hero: {
      headline: text(hero.headline, fallback.headline),
      headlineAccent: text(hero.headlineAccent, fallback.headlineAccent),
      subtitle: text(hero.subtitle, fallback.subtitle),
      primaryCta: cta(hero.primaryCta, fallback.primaryCta) ?? fallback.primaryCta,
      secondaryCta: cta(hero.secondaryCta, fallback.secondaryCta),
      brandMark: text(hero.brandMark, fallback.brandMark),
      scrollHint: text(hero.scrollHint, fallback.scrollHint),
      videoSrc: text(hero.videoSrc, fallback.videoSrc),
      skylineSrc: text(hero.skylineSrc, fallback.skylineSrc),
      videoStart:
        typeof hero.videoStart === "number" && Number.isFinite(hero.videoStart)
          ? Math.min(600, Math.max(0, hero.videoStart))
          : fallback.videoStart,
      scrubDistance:
        typeof hero.scrubDistance === "number" && Number.isFinite(hero.scrubDistance)
          ? Math.min(12_000, Math.max(800, Math.round(hero.scrubDistance)))
          : fallback.scrubDistance,
    },
    updatedAt: text(value.updatedAt, new Date().toISOString()),
  }
}

async function readContentFile(): Promise<SiteContent> {
  try {
    const raw = await fs.readFile(CONTENT_FILE, "utf8")
    return normalizeSiteContent(JSON.parse(raw))
  } catch {
    return DEFAULT_SITE_CONTENT
  }
}

/** Read the homepage copy on the server. Cached until the backend tags it stale. */
export async function getSiteContent(): Promise<SiteContent> {
  "use cache"
  cacheLife("minutes")
  cacheTag("site-content")
  return readContentFile()
}

function mergeContent(base: SiteContent, patch: unknown): SiteContent {
  if (!patch || typeof patch !== "object") return base
  const p = patch as Partial<SiteContent> & Record<string, unknown>
  return normalizeSiteContent({
    ...base,
    ...(p.brand && typeof p.brand === "object" ? { brand: { ...base.brand, ...p.brand } } : {}),
    ...(Array.isArray(p.nav) ? { nav: p.nav } : {}),
    ...(p.navCta !== undefined ? { navCta: p.navCta } : {}),
    ...(p.hero && typeof p.hero === "object" ? { hero: { ...base.hero, ...p.hero } } : {}),
  })
}

/** Persist a new version of the homepage copy (called by the content API). */
export async function writeSiteContent(input: unknown): Promise<SiteContent> {
  const current = await readContentFile()
  const next = mergeContent(current, input)
  next.updatedAt = new Date().toISOString()
  await fs.mkdir(path.dirname(CONTENT_FILE), { recursive: true })
  await fs.writeFile(CONTENT_FILE, `${JSON.stringify(next, null, 2)}\n`, "utf8")
  revalidateTag("site-content", { expire: 0 })
  return next
}
