"use client";
import { ArrowUpRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { bps, pct, usd } from "@/lib/data";
import { Stat } from "@/components/ui";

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

export default function Numbers() {
  const q = useQuery({ queryKey: ["stats"], queryFn: async () => (await (await fetch("/data/stats.json")).json()) as Stats, staleTime: Infinity });
  const s = q.data;
  if (!s) return <p className="text-muted">Loading…</p>;
  const maxB = Math.max(...s.yield_buckets.map((b) => b.n));
  const o = s.oracle;
  return (
    <div className="space-y-8">
      <header className="rise">
        <h1 className="text-4xl font-extrabold tracking-tight">The numbers</h1>
        <p className="text-muted mt-2 max-w-3xl">Every figure on this page is computed from public data files (Zillow, Realtor.com, FHFA, FRED), the same files whose
          sha256 hashes the oracle puts on chain. Data as of {s.as_of}. {s.history_months_total.toLocaleString()} city-months of real history.</p>
      </header>

      <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
        <Stat label="Housing perps" value={String(s.perps)} sub={`${s.metros} metros + US index`} />
        <Stat label="Median rent yield" value={bps(s.median_yield_bps)} tone="gold" sub={`${bps(s.min_yield_bps)} to ${bps(s.max_yield_bps)}`} />
        <Stat label="Positive carry" value={`${s.positive_carry}/${s.metros}`} tone="up" sub={`yield above ${bps(s.usdc_rate_bps)} cash rate`} />
        <Stat label="Rising YoY" value={`${s.rising}`} tone="up" sub={`${s.falling} falling: shorts and hedgers matter`} />
        <Stat label="3-source oracle" value={`${o.three_sources}/${o.cities}`} sub="Zillow · Realtor.com · FHFA" />
        <Stat label="Median overrode Zillow" value={`${o.median_not_zillow} cities`} sub={`max shift ${o.max_median_vs_zillow_pct}%`} />
        <Stat label="Crashed > 30% before" value={`${s.crashed_over_30pct} cities`} tone="down" sub="peak-to-trough, real history" />
        <Stat label="Median worst drawdown" value={pct(s.drawdown_median_pct, 1)} tone="down" sub="why owners need a hedge" />
      </section>

      <section className="grid lg:grid-cols-2 gap-5">
        <div className="card p-4">
          <h2 className="font-bold mb-1">What longs earn: rent yield across {s.metros} cities</h2>
          <p className="text-xs text-muted mb-3">Gross yield = Zillow rent × 12 ÷ Zillow home value. Net carry to longs = yield − {bps(s.usdc_rate_bps)} USDC rate.</p>
          <div className="space-y-2">
            {s.yield_buckets.map((b) => (
              <div key={b.label} className="flex items-center gap-2 text-sm num">
                <span className="w-16 text-muted">{b.label}</span>
                <div className="flex-1 bg-bg rounded h-5 overflow-hidden"><div className="h-full bg-gold/80" style={{ width: `${(b.n / maxB) * 100}%` }} /></div>
                <span className="w-8 text-right">{b.n}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card p-4">
          <h2 className="font-bold mb-1">Does the oracle agree with itself?</h2>
          <p className="text-xs text-muted mb-3">Each council member reveals the value implied by one source; the chain stores the median.</p>
          <dl className="grid grid-cols-2 gap-y-2 text-sm num">
            <dt className="text-muted">Cities with all 3 sources</dt><dd className="text-right">{o.three_sources} / {o.cities}</dd>
            <dt className="text-muted">Realtor.com vs Zillow (median gap)</dt><dd className="text-right">{o.realtor_abs_dev_median_pct}%</dd>
            <dt className="text-muted">FHFA vs Zillow (median gap)</dt><dd className="text-right">{o.fhfa_abs_dev_median_pct}%</dd>
            <dt className="text-muted">Largest median vs Zillow shift</dt><dd className="text-right">{o.max_median_vs_zillow_pct}%</dd>
            <dt className="text-muted">Cities where Zillow was the outlier</dt><dd className="text-right">{o.median_not_zillow}</dd>
            <dt className="text-muted">Median YoY: Realtor.com asking / FHFA</dt><dd className="text-right">{pct(o.realtor_yoy_median_pct)} / {pct(o.fhfa_yoy_median_pct)}</dd>
          </dl>
          <p className="text-[11px] text-muted mt-3">Asking prices (Realtor.com) are falling while transaction prices (FHFA) still rise: exactly the disagreement a single-source oracle would hide.</p>
        </div>
      </section>

      {s.austin && (
        <section className="card p-5">
          <h2 className="font-bold">The demo scenario is real: Austin, {s.austin.from.slice(0, 7)} → {s.austin.to.slice(0, 7)}</h2>
          <div className="grid sm:grid-cols-4 gap-3 mt-3">
            <Stat label="Austin home index" value={pct(s.austin.change_pct)} tone="down" sub={`${usd(s.austin.from_v)} → ${usd(s.austin.to_v)}`} />
            <Stat label="Typical owner lost" value={usd(s.austin.homeowner_loss_on_home)} tone="down" sub="on the home's value" />
            <Stat label="Owner Shield 1× short" value={pct(s.austin.short1x_hedge_gain_pct)} tone="up" sub="offsets the loss, no sale needed" />
            <Stat label="Unhedged 5× long" value={pct(s.austin.long5x_return_pct, 1)} tone="down" sub="Atomis liquidates in 25% steps" />
          </div>
          <p className="text-sm text-muted mt-3">Replay it on chain: <code className="num">npx tsx src/publish.ts --replay AUSTIN-HOME --from 2022-06</code>. REPLAY markets are labelled and separate from live ones.</p>
        </section>
      )}

      <section className="grid lg:grid-cols-3 gap-5">
        <Table title="Highest rent yield" rows={s.top_yield} col={(r) => <span className="text-gold">{bps(r.yield_bps)}</span>} />
        <Table title="Fastest rising (YoY)" rows={s.top_risers} col={(r) => <span className="text-up">{pct(r.yoy_pct)}</span>} />
        <Table title="Falling: where shorts and hedges pay" rows={s.top_fallers} col={(r) => <span className="text-down">{pct(r.yoy_pct)}</span>} />
      </section>

      <section className="card p-4">
        <h2 className="font-bold mb-2">Housing does crash: worst peak-to-trough falls in our 200 cities</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm num">
            <thead className="text-xs text-muted"><tr className="[&>th]:text-left [&>th]:font-normal [&>th]:py-1"><th>City</th><th>Peak</th><th>Trough</th><th>Fall</th></tr></thead>
            <tbody>{s.drawdowns_worst.map((d) => (
              <tr key={d.id} className="border-t border-line [&>td]:py-2">
                <td><Link className="hover:text-accent" href={`/markets?m=${encodeURIComponent(d.id)}`}>{d.name}</Link></td>
                <td>{d.peak.slice(0, 7)} · {usd(d.peak_v)}</td><td>{d.trough.slice(0, 7)} · {usd(d.trough_v)}</td>
                <td className="text-down">{pct(d.dd_pct, 1)}</td>
              </tr>))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card p-4">
        <h2 className="font-bold mb-2">What went wrong before, and what Atomis does instead</h2>
        <table className="w-full text-sm">
          <tbody>{LESSONS.map((l) => (
            <tr key={l.who + l.what} className="border-t border-line align-top [&>td]:py-2 [&>td]:pr-3">
              <td className="font-semibold w-56">{l.who}</td>
              <td className="text-muted">{l.what} {l.src && <a href={l.src} target="_blank" rel="noreferrer" className="text-accent text-xs">source <ArrowUpRight size={12} className="inline-block align-[-2px]" aria-hidden /></a>}</td>
              <td className="text-up">{l.fix}</td>
            </tr>))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Table({ title, rows, col }: { title: string; rows: Row[]; col: (r: Row) => React.ReactNode }) {
  return (
    <div className="card p-4">
      <h3 className="font-bold mb-2">{title}</h3>
      <table className="w-full text-sm num"><tbody>{rows.map((r) => (
        <tr key={r.id} className="border-t border-line [&>td]:py-2">
          <td><Link className="hover:text-accent" href={`/markets?m=${encodeURIComponent(r.id)}`}>{r.name}</Link></td>
          <td className="text-right text-muted">{usd(r.level)}</td>
          <td className="text-right">{col(r)}</td>
        </tr>))}</tbody></table>
    </div>
  );
}
