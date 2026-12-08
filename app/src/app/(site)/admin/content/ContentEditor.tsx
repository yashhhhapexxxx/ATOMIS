"use client";

import { useEffect, useState } from "react";
import type { SiteContent } from "@/lib/site-content-types";

const input =
  "w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-accent";

export default function ContentEditor() {
  const [content, setContent] = useState<SiteContent | null>(null);
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/site-content")
      .then((r) => r.json())
      .then((data: SiteContent) => setContent(data))
      .catch(() => setError("Could not load the content backend."));
  }, []);

  function patchHero<K extends keyof SiteContent["hero"]>(key: K, value: SiteContent["hero"][K]) {
    setContent((current) =>
      current ? { ...current, hero: { ...current.hero, [key]: value } } : current,
    );
  }

  async function save() {
    if (!content) return;
    setBusy(true);
    setStatus(null);
    setError(null);
    try {
      const response = await fetch("/api/site-content", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(content),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? `HTTP ${response.status}`);
      setContent(payload.content);
      setStatus("Saved. The homepage will use the new copy on its next request.");
    } catch (err) {
      setError(String((err as Error).message ?? err));
    } finally {
      setBusy(false);
    }
  }

  if (!content) {
    return <p className="text-sm text-muted">{error ?? "Loading homepage content…"}</p>;
  }

  return (
    <div className="space-y-6">
      <section className="card p-5 sm:p-6">
        <h2 className="font-medium">Brand</h2>
        <div className="grid sm:grid-cols-2 gap-4 mt-4">
          <label className="text-sm">
            <span className="text-muted">Name</span>
            <input
              className={`${input} mt-1`}
              value={content.brand.name}
              onChange={(e) => setContent({ ...content, brand: { ...content.brand, name: e.target.value } })}
            />
          </label>
          <label className="text-sm">
            <span className="text-muted">Home link</span>
            <input
              className={`${input} mt-1`}
              value={content.brand.href}
              onChange={(e) => setContent({ ...content, brand: { ...content.brand, href: e.target.value } })}
            />
          </label>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="font-medium">Hero heading and copy</h2>
        <p className="text-xs text-muted mt-1">
          These fields are read by the server from <code>content/site.json</code>. No rebuild is needed.
        </p>
        <div className="grid sm:grid-cols-2 gap-4 mt-4">
          <label className="text-sm">
            <span className="text-muted">Headline line 1</span>
            <input className={`${input} mt-1`} value={content.hero.headline} onChange={(e) => patchHero("headline", e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="text-muted">Headline line 2</span>
            <input className={`${input} mt-1`} value={content.hero.headlineAccent} onChange={(e) => patchHero("headlineAccent", e.target.value)} />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="text-muted">Subtitle</span>
            <textarea className={`${input} mt-1 min-h-28`} value={content.hero.subtitle} onChange={(e) => patchHero("subtitle", e.target.value)} />
          </label>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="font-medium">Calls to action</h2>
        <div className="grid sm:grid-cols-2 gap-5 mt-4">
          <div className="space-y-2">
            <div className="text-sm font-semibold">Primary</div>
            <input className={input} value={content.hero.primaryCta.label} onChange={(e) => patchHero("primaryCta", { ...content.hero.primaryCta, label: e.target.value })} />
            <input className={input} value={content.hero.primaryCta.href} onChange={(e) => patchHero("primaryCta", { ...content.hero.primaryCta, href: e.target.value })} />
          </div>
          <div className="space-y-2">
            <div className="text-sm font-semibold">Secondary</div>
            {content.hero.secondaryCta ? (
              <>
                <input className={input} value={content.hero.secondaryCta.label} onChange={(e) => patchHero("secondaryCta", { ...content.hero.secondaryCta!, label: e.target.value })} />
                <input className={input} value={content.hero.secondaryCta.href} onChange={(e) => patchHero("secondaryCta", { ...content.hero.secondaryCta!, href: e.target.value })} />
                <button type="button" className="text-xs text-muted hover:text-text" onClick={() => patchHero("secondaryCta", null)}>Remove secondary</button>
              </>
            ) : (
              <button type="button" className="text-xs text-accent" onClick={() => patchHero("secondaryCta", { label: "Explore predictions", href: "/predict" })}>Add secondary</button>
            )}
          </div>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="font-medium">Scroll sequence</h2>
        <div className="grid sm:grid-cols-2 gap-4 mt-4">
          <label className="text-sm">
            <span className="text-muted">Brand mark revealed at the end</span>
            <input className={`${input} mt-1`} value={content.hero.brandMark} onChange={(e) => patchHero("brandMark", e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="text-muted">Scroll hint</span>
            <input className={`${input} mt-1`} value={content.hero.scrollHint} onChange={(e) => patchHero("scrollHint", e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="text-muted">Video URL</span>
            <input className={`${input} mt-1`} value={content.hero.videoSrc} onChange={(e) => patchHero("videoSrc", e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="text-muted">Skyline cutout URL</span>
            <input className={`${input} mt-1`} value={content.hero.skylineSrc} onChange={(e) => patchHero("skylineSrc", e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="text-muted">Video start (seconds)</span>
            <input
              className={`${input} mt-1 num`}
              type="number"
              min={0}
              max={600}
              step={0.1}
              value={content.hero.videoStart}
              onChange={(e) => patchHero("videoStart", Number(e.target.value))}
            />
          </label>
          <label className="text-sm">
            <span className="text-muted">Scrub distance (px)</span>
            <input
              className={`${input} mt-1 num`}
              type="number"
              min={800}
              max={12000}
              step={100}
              value={content.hero.scrubDistance}
              onChange={(e) => patchHero("scrubDistance", Number(e.target.value))}
            />
          </label>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="font-medium">Publish</h2>
        <p className="text-xs text-muted mt-1">
          Set <code>CONTENT_ADMIN_TOKEN</code> on the server to require a write token in production.
          In development, writes work without one.
        </p>
        <div className="flex flex-wrap items-end gap-3 mt-4">
          <label className="text-sm flex-1 min-w-56">
            <span className="text-muted">Admin token (optional in development)</span>
            <input className={`${input} mt-1`} type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Bearer token" />
          </label>
          <button type="button" onClick={save} disabled={busy} className="btn bg-accent text-white">
            {busy ? "Saving…" : "Save homepage copy"}
          </button>
        </div>
        {status && <p className="text-sm text-up mt-3">{status}</p>}
        {error && <p className="text-sm text-down mt-3">{error}</p>}
      </section>
    </div>
  );
}
