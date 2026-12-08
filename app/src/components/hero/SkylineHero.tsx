"use client"

import Link from "next/link"
import { useEffect, useRef, useState, type CSSProperties } from "react"
import type { Cta, NavItem } from "@/lib/site-content-types"

// ─────────────────────────────────────────────────────────────
// SKYLINE HERO — scroll-scrubbed video opening screen
//
// Port of the "Tokyo skyline" hero. Scroll drives video.currentTime
// forward and backward while the stage stays pinned; nothing else moves.
// The footage pulls back out of a window onto the open skyline. Only once
// the video has reached its LAST frame does the scroll keep driving two
// extra layers: the brand mark composes in, then the transparent skyline
// cutout — pixel-aligned with that last frame — fades in on top of it so
// the buildings appear to stand in front of the word.
//
// Integration notes (vs. the original body-lock version):
// - The stage is pinned with position: sticky inside a tall shell instead
//   of locking <body>, so the page can continue into the sections below.
// - The video is fetched whole into a blob before scrubbing, so seeks
//   never wait on the network. Serve an MP4 with dense keyframes
//   (public/hero/skyline-scrub.mp4 uses one every 4 frames): with a single
//   keyframe every backward seek re-decodes from frame 0 and stutters.
// ─────────────────────────────────────────────────────────────

const IMPACT = "Impact, Haettenschweiler, 'Arial Narrow Bold', 'Franklin Gothic Bold', sans-serif"
const SANS =
  "var(--font-inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

// Warm sunset palette from the original — the footage is a sunset, and
// cool tints turn it muddy.
const COL_BG = "var(--dark)"
const COL_TEXT = "#fff4e8"

// Progress breakpoints, as tuned in the original: the window clears inside
// the first quarter, the video owns the scroll until 0.78, and the reveal
// happens only on the final, still frame.
const TITLE_END = 0.3
const VIDEO_END = 0.78
const BRAND_START = 0.8
const BRAND_END = 0.93
const SKYLINE_START = 0.85
const SKYLINE_END = 0.96

const BLOB_TIMEOUT_MS = 4000

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export interface SkylineHeroProps {
  brand: { name: string; href: string }
  navItems: NavItem[]
  navCta: Cta | null
  headline: string
  headlineAccent?: string
  subtitle?: string
  primaryCta: Cta
  secondaryCta?: Cta | null
  brandMark?: string
  scrollHint?: string
  videoSrc: string
  /** Transparent PNG/WebP of just the skyline, cropped identically to the video's last frame. */
  skylineSrc: string
  videoStart?: number
  scrubDistance?: number
}

export default function SkylineHero({
  brand,
  navItems,
  navCta,
  headline,
  headlineAccent,
  subtitle,
  primaryCta,
  secondaryCta,
  brandMark = brand.name,
  scrollHint = "SCROLL",
  videoSrc,
  skylineSrc,
  videoStart = 0,
  scrubDistance = 3200,
}: SkylineHeroProps) {
  const shellRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const titleRef = useRef<HTMLDivElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const hintRef = useRef<HTMLDivElement>(null)
  const brandRef = useRef<HTMLDivElement>(null)
  const skylineRef = useRef<HTMLImageElement>(null)
  const progressBarRef = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const videoEl = videoRef.current
    const shellEl = shellRef.current
    if (!videoEl || !shellEl) return
    const video: HTMLVideoElement = videoEl
    const shell: HTMLDivElement = shellEl

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
    let disposed = false
    let objectUrl: string | null = null
    let duration = 0
    let rafId = 0
    let targetProgress = 0
    let currentProgress = 0
    let started = false
    let isSeeking = false
    let queuedTime: number | null = null
    let lastSeekAt = 0

    const startTime = () => Math.min(videoStart, Math.max(0, duration - 0.25))

    // ── Source: whole file into memory, falling back to streaming. ──
    function assignSource(src: string) {
      if (disposed || video.getAttribute("src")) return
      video.src = src
      video.load()
    }
    const controller = new AbortController()
    const fallbackTimer = window.setTimeout(() => assignSource(videoSrc), BLOB_TIMEOUT_MS)
    fetch(videoSrc, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status))
        return res.blob()
      })
      .then((blob) => {
        if (disposed || video.getAttribute("src")) return
        window.clearTimeout(fallbackTimer)
        objectUrl = URL.createObjectURL(blob)
        assignSource(objectUrl)
      })
      .catch(() => {
        window.clearTimeout(fallbackTimer)
        assignSource(videoSrc)
      })

    const onLoadedMetadata = () => {
      duration = Number.isFinite(video.duration) ? video.duration : 0
      if (duration) video.currentTime = reduceMotion ? duration : startTime()
    }
    // Reveal only once a frame is decoded, so the fade never shows a blank box.
    const onLoadedData = () => setReady(true)

    const onSeeked = () => {
      isSeeking = false
      if (queuedTime !== null) {
        const next = queuedTime
        queuedTime = null
        isSeeking = true
        lastSeekAt = performance.now()
        video.currentTime = next
      }
    }

    function seekTo(time: number) {
      if (isSeeking) {
        queuedTime = time
        return
      }
      isSeeking = true
      lastSeekAt = performance.now()
      video.currentTime = time
    }

    function readScroll() {
      const total = Math.max(0, shell.offsetHeight - window.innerHeight)
      const scrolled = clamp(-shell.getBoundingClientRect().top, 0, total)
      targetProgress = total > 0 ? scrolled / total : 0
      if (targetProgress > 0.001) started = true
    }

    function frame() {
      currentProgress += (targetProgress - currentProgress) * 0.18
      if (Math.abs(targetProgress - currentProgress) < 0.0004) currentProgress = targetProgress

      if (duration > 0) {
        // A seek that never fires (browser hiccup) must not freeze the scrub.
        if (isSeeking && performance.now() - lastSeekAt > 500) isSeeking = false
        const from = startTime()
        const span = Math.max(0.01, duration - from)
        // Stop just short of the end: seeking to exactly `duration` shows a
        // black frame in some browsers, which would break the cutout overlay.
        const nextTime = Math.min(duration - 0.001, from + clamp(currentProgress / VIDEO_END, 0, 1) * span)
        if (Math.abs(video.currentTime - nextTime) > 0.01) seekTo(nextTime)
      }

      if (titleRef.current) {
        const t = 1 - clamp(currentProgress / TITLE_END, 0, 1)
        titleRef.current.style.opacity = String(t)
        titleRef.current.style.transform = `translateY(${(1 - t) * -24}px) scale(${0.96 + t * 0.04})`
        titleRef.current.style.filter = t < 1 ? `blur(${(1 - t) * 10}px)` : "none"
      }
      if (actionsRef.current) {
        // Invisible buttons must not stay clickable.
        actionsRef.current.style.pointerEvents = currentProgress < TITLE_END * 0.4 ? "auto" : "none"
      }

      if (hintRef.current) {
        hintRef.current.style.opacity = started ? "0" : "1"
      }

      if (brandRef.current) {
        const t = clamp((currentProgress - BRAND_START) / (BRAND_END - BRAND_START), 0, 1)
        brandRef.current.style.opacity = String(t)
        brandRef.current.style.transform = `translateY(${(1 - t) * 16}px) scale(${0.98 + t * 0.02})`
        brandRef.current.style.filter = t < 1 ? `blur(${(1 - t) * 6}px)` : "none"
        brandRef.current.style.letterSpacing = `${(1 - t) * 0.25}em`
      }

      if (skylineRef.current) {
        // Opacity only — any transform breaks the pixel alignment with the last frame.
        const t = clamp((currentProgress - SKYLINE_START) / (SKYLINE_END - SKYLINE_START), 0, 1)
        skylineRef.current.style.opacity = String(t)
      }

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${currentProgress})`
      }

      rafId = requestAnimationFrame(frame)
    }

    video.addEventListener("loadedmetadata", onLoadedMetadata)
    video.addEventListener("loadeddata", onLoadedData)
    video.addEventListener("seeked", onSeeked)

    if (!reduceMotion) {
      readScroll()
      window.addEventListener("scroll", readScroll, { passive: true })
      window.addEventListener("resize", readScroll)
      rafId = requestAnimationFrame(frame)
    }

    return () => {
      disposed = true
      controller.abort()
      window.clearTimeout(fallbackTimer)
      video.removeEventListener("loadedmetadata", onLoadedMetadata)
      video.removeEventListener("loadeddata", onLoadedData)
      video.removeEventListener("seeked", onSeeked)
      window.removeEventListener("scroll", readScroll)
      window.removeEventListener("resize", readScroll)
      cancelAnimationFrame(rafId)
      video.removeAttribute("src")
      video.load()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [videoSrc, videoStart])

  return (
    <div
      ref={shellRef}
      className="sky-hero-shell"
      style={{ "--scrub-distance": `${scrubDistance}px` } as CSSProperties}
    >
      <style>{`
        .sky-hero-shell {
          position: relative;
          height: calc(100dvh + var(--scrub-distance, 3200px));
          background: ${COL_BG};
        }
        .sky-hero-stage {
          position: sticky;
          top: 0;
          height: 100dvh;
          overflow: hidden;
          isolation: isolate;
          background: ${COL_BG};
        }
        .sky-hero-nav-link {
          color: rgba(255,244,232,0.85);
          text-decoration: none;
          transition: color 200ms ease;
        }
        .sky-hero-nav-link:hover,
        .sky-hero-nav-link:focus-visible { color: ${COL_TEXT}; }
        .sky-hero-cta {
          transition: transform 160ms ease, background 160ms ease, color 160ms ease;
        }
        .sky-hero-cta:hover { transform: translateY(-1px); }
        .sky-hero-cta:active { transform: translateY(0) scale(0.985); }
        .sky-hero-primary {
          background: ${COL_TEXT};
          color: var(--dark);
          border: 1px solid ${COL_TEXT};
        }
        .sky-hero-primary:hover { background: #fff; border-color: #fff; }
        .sky-hero-glass {
          background: rgba(255,244,232,0.08);
          border: 1px solid rgba(255,244,232,0.14);
          backdrop-filter: blur(16px) saturate(160%);
          -webkit-backdrop-filter: blur(16px) saturate(160%);
        }
        .sky-hero-secondary { color: ${COL_TEXT}; }
        .sky-hero-secondary:hover { background: rgba(255,244,232,0.16); }
        @keyframes sky-hero-bounce {
          0%, 100% { transform: translateY(0); opacity: 0.5; }
          50% { transform: translateY(5px); opacity: 1; }
        }
        @media (max-width: 820px) {
          .sky-hero-nav-center {
            position: absolute;
            top: calc(clamp(14px, 3vh, 28px) + 52px);
            left: 50%;
            transform: translateX(-50%);
            gap: 16px !important;
          }
          .sky-hero-nav-center a { font-size: 12px !important; }
          .sky-hero-shell {
            height: calc(100dvh + min(1900px, var(--scrub-distance, 3200px))) !important;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .sky-hero-shell { height: 100dvh !important; }
          .sky-hero-bounce { animation: none !important; }
        }
      `}</style>

      <section className="sky-hero-stage" aria-label={`${brand.name} introduction`}>
        <video
          ref={videoRef}
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          disablePictureInPicture
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: ready ? 1 : 0,
            visibility: ready ? "visible" : "hidden",
            transition: "opacity 0.6s ease",
            zIndex: 0,
          }}
        />

        {/* Brand mark — above the video, below the skyline cutout, so buildings sit in front of it. */}
        <div
          ref={brandRef}
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "0 8% 20vh",
            textAlign: "center",
            opacity: 0,
            pointerEvents: "none",
            zIndex: 1,
            willChange: "opacity, transform, filter",
          }}
        >
          <span
            style={{
              fontFamily: IMPACT,
              fontWeight: 400,
              fontSize: "clamp(56px, 15vw, 240px)",
              lineHeight: 1.05,
              letterSpacing: "-0.01em",
              color: COL_TEXT,
              textShadow: "0 8px 60px rgba(0,0,0,0.45)",
              whiteSpace: "nowrap",
            }}
          >
            {brandMark}
          </span>
        </div>

        {/* Skyline cutout — transparent everywhere but the buildings, pixel-aligned with the last frame. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={skylineRef}
          src={skylineSrc}
          alt=""
          aria-hidden="true"
          decoding="async"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0,
            pointerEvents: "none",
            zIndex: 2,
            willChange: "opacity",
          }}
        />

        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(26,15,10,0.35), rgba(26,15,10,0) 30%, rgba(26,15,10,0.15) 70%, rgba(26,15,10,0.55))",
            pointerEvents: "none",
            zIndex: 3,
          }}
        />

        {/* Headline, subcopy and actions. */}
        <div
          ref={titleRef}
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 3,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "clamp(112px, 14vh, 160px) 6% clamp(80px, 11vh, 120px)",
            textAlign: "center",
            pointerEvents: "none",
            willChange: "opacity, transform, filter",
          }}
        >
          <h1
            style={{
              margin: 0,
              maxWidth: 1200,
              fontFamily: IMPACT,
              fontWeight: 400,
              fontSize: "clamp(36px, 6vw, 96px)",
              lineHeight: 1.04,
              letterSpacing: "-0.03em",
              color: COL_TEXT,
              textShadow: "0 4px 30px rgba(0,0,0,0.5)",
            }}
          >
            <span style={{ display: "block" }}>{headline}</span>
            {headlineAccent && <span style={{ display: "block" }}>{headlineAccent}</span>}
          </h1>

          {subtitle && (
            <p
              style={{
                margin: "clamp(20px, 3.4vh, 36px) auto 0",
                maxWidth: 720,
                fontFamily: SANS,
                fontWeight: 500,
                fontSize: "clamp(15px, 1.3vw, 18px)",
                lineHeight: 1.6,
                color: "rgba(255,244,232,0.9)",
                textShadow: "0 2px 18px rgba(0,0,0,0.55)",
              }}
            >
              {subtitle}
            </p>
          )}

          <div
            ref={actionsRef}
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              marginTop: "clamp(24px, 4vh, 40px)",
              pointerEvents: "auto",
            }}
          >
            <Link
              href={primaryCta.href}
              className="sky-hero-cta sky-hero-primary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                borderRadius: 999,
                padding: "clamp(12px, 1.5vw, 15px) clamp(22px, 2.4vw, 30px)",
                fontFamily: SANS,
                fontWeight: 600,
                fontSize: "clamp(14px, 1.15vw, 16px)",
                textDecoration: "none",
                boxShadow: "0 10px 34px rgba(0,0,0,0.25)",
              }}
            >
              {primaryCta.label}
            </Link>
            {secondaryCta && (
              <Link
                href={secondaryCta.href}
                className="sky-hero-cta sky-hero-glass sky-hero-secondary"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  borderRadius: 999,
                  padding: "clamp(12px, 1.5vw, 15px) clamp(20px, 2.2vw, 28px)",
                  fontFamily: SANS,
                  fontWeight: 600,
                  fontSize: "clamp(14px, 1.15vw, 16px)",
                  textDecoration: "none",
                }}
              >
                {secondaryCta.label}
              </Link>
            )}
          </div>
        </div>

        {/* Top bar: wordmark, liquid-glass nav pill, CTA. Always visible. */}
        <header
          style={{
            position: "absolute",
            top: "clamp(14px, 3vh, 28px)",
            left: 0,
            right: 0,
            zIndex: 4,
            padding: "0 clamp(16px, 3.5vw, 56px)",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr",
              alignItems: "center",
              gap: 16,
              maxWidth: 1560,
              margin: "0 auto",
            }}
          >
            <Link
              href={brand.href}
              style={{
                justifySelf: "start",
                fontFamily: SANS,
                fontWeight: 800,
                fontSize: "clamp(16px, 1.5vw, 19px)",
                letterSpacing: "0.02em",
                color: COL_TEXT,
                textDecoration: "none",
                textShadow: "0 2px 14px rgba(0,0,0,0.35)",
                whiteSpace: "nowrap",
              }}
            >
              {brand.name}
            </Link>

            {navItems.length === 0 ? <span aria-hidden /> : (
            <nav
              className="sky-hero-nav-center sky-hero-glass"
              aria-label="Primary"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(14px, 2.5vw, 28px)",
                padding: "clamp(8px, 1.4vw, 12px) clamp(18px, 3vw, 28px)",
                borderRadius: 999,
              }}
            >
              {navItems.map((item) => (
                <Link
                  key={`${item.label}-${item.href}`}
                  href={item.href}
                  className="sky-hero-nav-link"
                  style={{
                    fontFamily: SANS,
                    fontWeight: 600,
                    fontSize: "clamp(12px, 1.4vw, 14px)",
                    whiteSpace: "nowrap",
                  }}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            )}

            <div style={{ justifySelf: "end" }}>
              {navCta && (
                <Link
                  href={navCta.href}
                  className="sky-hero-cta sky-hero-glass sky-hero-secondary"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    borderRadius: 999,
                    padding: "clamp(8px, 1.2vw, 11px) clamp(14px, 1.8vw, 20px)",
                    fontFamily: SANS,
                    fontWeight: 600,
                    fontSize: "clamp(12px, 1.4vw, 14px)",
                    textDecoration: "none",
                    whiteSpace: "nowrap",
                  }}
                >
                  {navCta.label}
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Scroll hint. */}
        <div
          ref={hintRef}
          style={{
            position: "absolute",
            left: "50%",
            bottom: "clamp(20px, 6vh, 48px)",
            transform: "translateX(-50%)",
            zIndex: 4,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
            color: "rgba(255,244,232,0.75)",
            fontFamily: SANS,
            fontSize: "clamp(10px, 1.4vw, 12px)",
            fontWeight: 600,
            letterSpacing: "0.3em",
            pointerEvents: "none",
            transition: "opacity 0.4s ease",
          }}
        >
          <span style={{ paddingLeft: "0.3em" }}>{scrollHint}</span>
          <svg
            className="sky-hero-bounce"
            width="14"
            height="18"
            viewBox="0 0 14 18"
            aria-hidden="true"
            style={{ animation: "sky-hero-bounce 1.6s ease-in-out infinite" }}
          >
            <path
              d="M7 1 L7 17 M2 12 L7 17 L12 12"
              stroke="currentColor"
              strokeWidth="1.5"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Scrub progress. */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 2,
            background: "rgba(255,244,232,0.12)",
            zIndex: 4,
          }}
        >
          <div
            ref={progressBarRef}
            style={{
              height: "100%",
              width: "100%",
              background: "linear-gradient(90deg, rgba(255,244,232,0.5), rgba(255,244,232,0.95))",
              transform: "scaleX(0)",
              transformOrigin: "left center",
            }}
          />
        </div>
      </section>
    </div>
  )
}
