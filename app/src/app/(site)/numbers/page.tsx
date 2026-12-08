"use client";
// Research. Bento layout (reference: Attio's grid): every tile opens with a bold title and a grey line,
// then one visual. Same figures and copy as before, only arranged and drawn.
import { ArrowUpRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { bps, pct, usd } from "@/lib/data";

interface Row { id: string; name: string; yoy_pct: number; yield_bps: number; level: number; carry_pct: number }
interface Stats {
  as_of: string; perps: number; metros: number; rising: number; falling: number; median_yield_bps: number; min_yield_bps: number; max_yield_bps: number;
  positive_carry: number; usdc_rate_bps: number; yield_buckets: { label: string; n: number }[];
  top_yield: Row[]; top_risers: Row[]; top_fallers: Row[];
  drawdowns_worst: { id: string; name: string; dd_pct: number; peak: string; trough: string; peak_v: number; trough_v: number }[];
  drawdown_median_pct: number; crashed_over_30pct: number; history_months_total: number;
  oracle: { cities: number; three_sources: number; median_not_zillow: number; max_median_vs_zillow_pct: number; realtor_abs_dev_median_pct: number; fhfa_abs_dev_median_pct: number; realtor_yoy_median_pct: number; fhfa_yoy_median_pct: number };
  austin: { from: string; to: string; from_v: number; to_v: number; change_pct: number; homeowner_loss_on_home: number; long5x_return_pct: number; short1x_hedge_gain_pct: number } | null;
}

const LESSONS = [
  { who: "Parcl (Solana housing perps)", what: "TVL fell ~40% ($185.6M → ~$112M) right after its April 2024 airdrop; ~$74M withdrawn.", fix: "7-day LP lock, rewards for accuracy not volume, LP-backed OI caps", src: "https://www.coinspeaker.com/parcl-investors-withdraw-airdrop/" },
  { who: "Parcl", what: "Perps paid price change only, US cities only.", fix: "Longs earn rent through funding; 200 cities + rents, Airbnb, restaurants", src: "https://mimic.substack.com/p/token-picks-parcl" },
  { who: "RealT (tokenized Detroit homes)", what: "Detroit sued over 408 homes; rent payments suspended Feb 2026; liquidation July 2026.", fix: "Synthetic: no buildings held, so no landlord or city can stop the rent", src: "https://cryptobriefing.com/realt-crypto-real-estate-collapse/" },
  { who: "Polymarket × Parcl housing markets", what: "Housing markets since Jan 2026, priced from one data provider.", fix: "3 independent sources, median on chain, file hashes public", src: "https://www.theblock.co/news/business/2026-01-05-polymarket-housing-price-indices-prediction-markets-parcl-partnership-384344" },
  { who: "CME housing futures, HedgeStreet, London FOX", what: "Died for lack of a natural short side.", fix: "Owner Shield: homeowners are the natural shorts, hedge in one click", src: "" },
];

const EASE = [0.32, 0.72, 0, 1] as const;

function Tile({ span, title, desc, children, i = 0 }: { span: string; title: string; desc?: React.ReactNode; children: React.ReactNode; i?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.article className={`rs-tile ${span}`} initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.8, ease: EASE, delay: (i % 3) * 0.08 }}>
      <p className="rs-t"><b>{title}</b>{desc && <> {desc}</>}</p>
      <div className="rs-viz">{children}</div>
    </motion.article>
  );
}

// grows from zero when scrolled into view
function Grow({ dir, v, className, style }: { dir: "x" | "y"; v: number; className?: string; style?: React.CSSProperties }) {
  const reduce = useReducedMotion();
  const k = dir === "x" ? "scaleX" : "scaleY";
  return <motion.i className={className} style={{ ...style, transformOrigin: dir === "x" ? "left" : "bottom" }}
    initial={reduce ? false : { [k]: 0 }} whileInView={{ [k]: Math.max(0.02, v) }} viewport={{ once: true }} transition={{ duration: 1, ease: EASE }} />;
}

export default function Numbers() {
  const q = useQuery({ queryKey: ["stats"], queryFn: async () => (await (await fetch("/data/stats.json")).json()) as Stats, staleTime: Infinity });
  const [hb, setHb] = useState<number | null>(null);
  const [tab, setTab] = useState(0);
  const [dd, setDd] = useState(0);
  const s = q.data;
  if (!s) return <p className="text-muted">Loading…</p>;
  const maxB = Math.max(...s.yield_buckets.map((b) => b.n));
  const o = s.oracle;
  const KPI = [
    { label: "Housing perps", value: String(s.perps), sub: `${s.metros} metros + US index` },
    { label: "Median rent yield", value: bps(s.median_yield_bps), sub: `${bps(s.min_yield_bps)} to ${bps(s.max_yield_bps)}`, tone: "brass" },
    { label: "Positive carry", value: `${s.positive_carry}/${s.metros}`, sub: `yield above ${bps(s.usdc_rate_bps)} cash rate`, tone: "up" },
    { label: "Rising YoY", value: `${s.rising}`, sub: `${s.falling} falling: shorts and hedgers matter`, tone: "up" },
    { label: "3-source oracle", value: `${o.three_sources}/${o.cities}`, sub: "Zillow · Realtor.com · FHFA" },
    { label: "Median overrode Zillow", value: `${o.median_not_zillow} cities`, sub: `max shift ${o.max_median_vs_zillow_pct}%` },
    { label: "Crashed > 30% before", value: `${s.crashed_over_30pct} cities`, sub: "peak-to-trough, real history", tone: "down" },
    { label: "Median worst drawdown", value: pct(s.drawdown_median_pct, 1), sub: "why owners need a hedge", tone: "down" },
  ];
  const LISTS = [
    { title: "Highest rent yield", rows: s.top_yield, val: (r: Row) => bps(r.yield_bps), n: (r: Row) => r.yield_bps, tone: "brass" },
    { title: "Fastest rising (YoY)", rows: s.top_risers, val: (r: Row) => pct(r.yoy_pct), n: (r: Row) => r.yoy_pct, tone: "up" },
    { title: "Falling: where shorts and hedges pay", rows: s.top_fallers, val: (r: Row) => pct(r.yoy_pct), n: (r: Row) => -r.yoy_pct, tone: "down" },
  ];
  const L = LISTS[tab];
  const lmax = Math.max(...L.rows.map(L.n));
  const ddMax = Math.max(...s.drawdowns_worst.map((d) => -d.dd_pct));
  const D = s.drawdowns_worst[dd];
  const gapMax = Math.max(o.realtor_abs_dev_median_pct, o.fhfa_abs_dev_median_pct, o.max_median_vs_zillow_pct);
  const a = s.austin;

  return (
    <div className="rs">
      <header className="pf-head">
        <div>
          <h1 className="pf-h1">The numbers</h1>
          <p className="pf-sub rs-lede">Every figure on this page is computed from public data files (Zillow, Realtor.com, FHFA, FRED), the same files whose
            sha256 hashes the oracle puts on chain. Data as of {s.as_of}. {s.history_months_total.toLocaleString()} city-months of real history.</p>
        </div>
      </header>

      <section className="rs-kpis" aria-label="Key figures">
        {KPI.map((k, i) => (
          <motion.div key={k.label} className="rs-kpi" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE, delay: i * 0.04 }}>
            <span className="rs-kpi-l">{k.label}</span>
            <span className={`rs-kpi-v num ${k.tone ? `is-${k.tone}` : ""}`}>{k.value}</span>
            <span className="rs-kpi-s">{k.sub}</span>
          </motion.div>
        ))}
      </section>

      <div className="rs-grid">
        <Tile span="rs-5" title={`What longs earn: rent yield across ${s.metros} cities.`}
          desc={<>Gross yield = Zillow rent × 12 ÷ Zillow home value. Net carry to longs = yield − {bps(s.usdc_rate_bps)} USDC rate.</>}>
          <div className="rs-cols" onPointerLeave={() => setHb(null)}>
            {s.yield_buckets.map((b, i) => (
              <div key={b.label} className={`rs-col ${hb === i ? "is-on" : ""} ${hb != null && hb !== i ? "is-dim" : ""}`} onPointerEnter={() => setHb(i)}>
                <span className="rs-col-n num">{b.n}</span>
                <div className="rs-col-bar"><Grow dir="y" v={b.n / maxB} /></div>
                <span className="rs-col-l num">{b.label}</span>
              </div>
            ))}
          </div>
        </Tile>

        <Tile span="rs-7" i={1} title="Does the oracle agree with itself?" desc="Each council member reveals the value implied by one source; the chain stores the median.">
          <div className="rs-oracle">
            <div className="rs-big">
              <div><span className="num">{o.three_sources} / {o.cities}</span><small>Cities with all 3 sources</small></div>
              <div><span className="num">{o.median_not_zillow}</span><small>Cities where Zillow was the outlier</small></div>
            </div>
            <ul className="rs-gaps">
              {[
                ["Realtor.com vs Zillow (median gap)", o.realtor_abs_dev_median_pct],
                ["FHFA vs Zillow (median gap)", o.fhfa_abs_dev_median_pct],
                ["Largest median vs Zillow shift", o.max_median_vs_zillow_pct],
              ].map(([k, v]) => (
                <li key={k as string}><span>{k}</span><b className="num">{v}%</b>
                  <div className="rs-track"><Grow dir="x" v={(v as number) / gapMax} /></div></li>
              ))}
              <li className="rs-yoy"><span>Median YoY: Realtor.com asking / FHFA</span><b className="num">{pct(o.realtor_yoy_median_pct)} / {pct(o.fhfa_yoy_median_pct)}</b></li>
            </ul>
            <p className="rs-note">Asking prices (Realtor.com) are falling while transaction prices (FHFA) still rise: exactly the disagreement a single-source oracle would hide.</p>
          </div>
        </Tile>

        {a && (
          <Tile span="rs-7" title={`The demo scenario is real: Austin, ${a.from.slice(0, 7)} → ${a.to.slice(0, 7)}.`}
            desc={<>REPLAY markets are labelled and separate from live ones.</>}>
            <div className="rs-austin">
              {[
                { label: "Austin home index", v: a.change_pct, sub: `${usd(a.from_v)} → ${usd(a.to_v)}` },
                { label: "Typical owner lost", v: null, money: a.homeowner_loss_on_home, sub: "on the home's value" },
                { label: "Owner Shield 1× short", v: a.short1x_hedge_gain_pct, sub: "offsets the loss, no sale needed" },
                { label: "Unhedged 5× long", v: a.long5x_return_pct, sub: "Atomis liquidates in 25% steps" },
              ].map((r) => (
                <div key={r.label} className="rs-arow">
                  <span className="rs-arow-l">{r.label}<small>{r.sub}</small></span>
                  <div className="rs-dv">
                    <i className="rs-zero" />
                    {r.v != null && <Grow dir="x" v={Math.abs(r.v) / 70} className={r.v < 0 ? "is-neg" : "is-pos"} />}
                  </div>
                  <b className={`num ${r.v == null || r.v < 0 ? "is-down" : "is-up"}`}>{r.v != null ? pct(r.v, 1) : usd(r.money!)}</b>
                </div>
              ))}
              <p className="rs-note">Replay it on chain: <code className="num">npx tsx src/publish.ts --replay AUSTIN-HOME --from 2022-06</code></p>
            </div>
          </Tile>
        )}

        <Tile span="rs-5" i={1} title={`Housing does crash: worst peak-to-trough falls in our ${s.metros} cities.`}>
          <div className="rs-dd">
            <div className="rs-dd-head">
              <Link href={`/markets?m=${encodeURIComponent(D.id)}`} className="rs-dd-name">{D.name}</Link>
              <span className="num is-down rs-dd-v">{pct(D.dd_pct, 1)}</span>
              <span className="rs-dd-s num">{D.peak.slice(0, 7)} · {usd(D.peak_v)} → {D.trough.slice(0, 7)} · {usd(D.trough_v)}</span>
            </div>
            <div className="rs-dd-bars" role="list">
              {s.drawdowns_worst.map((d, i) => (
                <button key={d.id} type="button" role="listitem" aria-label={`${d.name} ${pct(d.dd_pct, 1)}`}
                  className={`rs-dd-bar ${dd === i ? "is-on" : ""}`} onPointerEnter={() => setDd(i)} onFocus={() => setDd(i)} onClick={() => setDd(i)}>
                  <Grow dir="y" v={-d.dd_pct / ddMax} />
                </button>
              ))}
            </div>
          </div>
        </Tile>

        <Tile span="rs-12" title={L.title + "."}>
          <div className="pf-tabs rs-tabs" role="tablist">
            {LISTS.map((l, i) => (
              <button key={l.title} role="tab" aria-selected={tab === i} className={tab === i ? "is-on" : ""} onClick={() => setTab(i)}>{l.title}</button>
            ))}
          </div>
          <ol className="rs-rank">
            {L.rows.map((r, i) => (
              <motion.li key={`${tab}-${r.id}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE, delay: i * 0.025 }}>
                <span className="rs-rank-i num">{i + 1}</span>
                <Link href={`/markets?m=${encodeURIComponent(r.id)}`} className="rs-rank-n">{r.name}</Link>
                <span className="rs-rank-lv num">{usd(r.level)}</span>
                <div className="rs-track"><i className={`is-${L.tone}`} style={{ transform: `scaleX(${Math.max(0.02, L.n(r) / lmax)})` }} /></div>
                <b className={`num is-${L.tone}`}>{L.val(r)}</b>
              </motion.li>
            ))}
          </ol>
        </Tile>

        <Tile span="rs-12" title="What went wrong before, and what Atomis does instead.">
          <div className="rs-lessons">
            {LESSONS.map((l) => (
              <div key={l.who + l.what} className="rs-lesson">
                <b>{l.who}</b>
                <p>{l.what} {l.src && <a href={l.src} target="_blank" rel="noreferrer" className="rs-src">source <ArrowUpRight size={12} className="inline-block align-[-2px]" aria-hidden /></a>}</p>
                <p className="rs-fix">{l.fix}</p>
              </div>
            ))}
          </div>
        </Tile>
      </div>
    </div>
  );
}
