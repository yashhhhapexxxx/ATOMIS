"use client";
import { SRC_LABEL } from "./ui";
import { usd, type LiveFeed, type Tile } from "@/lib/data";

/** The 3-source oracle: what each council member reveals, the on-chain median, and the source file hashes. */
export default function OraclePanel({ t, feed }: { t: Tile; feed?: LiveFeed }) {
  const o = t.oracle;
  const median = o ? o.consensus / 1e6 : t.level;
  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Oracle: {o ? "3 independent sources, median on chain" : "council-signed source"}</h3>
        {feed && <span className="chip num">round {feed.round} {feed.paused ? "· PAUSED" : "· live"}</span>}
      </div>
      {o ? (
        <table className="w-full text-sm num">
          <thead className="text-xs text-muted"><tr><th className="text-left font-normal">Council member → source</th><th className="text-right font-normal">Value</th><th className="text-right font-normal">vs median</th></tr></thead>
          <tbody>
            {o.values.map((v, i) => {
              const src = o.sources[i];
              const tr = o.trends[src];
              const dv = (v / o.consensus - 1) * 100;
              return (
                <tr key={i} className="border-t border-line">
                  <td className="py-1.5">#{i + 1} {SRC_LABEL[src] ?? src}
                    <div className="text-[11px] text-muted">{tr ? `${tr.period} YoY ${tr.yoy_pct}% → monthly rate` : `level as of ${t.as_of}`} · sha256 {o.shas[i].slice(0, 10)}…</div></td>
                  <td className="text-right">{usd(v / 1e6)}</td>
                  <td className={`text-right ${Math.abs(dv) < 0.01 ? "text-gold" : "text-muted"}`}>{Math.abs(dv) < 0.01 ? "median" : `${dv > 0 ? "+" : ""}${dv.toFixed(2)}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <ul className="text-sm space-y-1">
          {Object.entries(t.source).map(([k, s]) => <li key={k}><span className="text-muted">{SRC_LABEL[k] ?? k}:</span> {s.attribution} <span className="num text-muted text-xs">sha256 {s.sha256.slice(0, 10)}…</span></li>)}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2 text-sm num">
        <div className="bg-bg rounded-lg p-2"><div className="text-[11px] text-muted">Indexer median</div>{usd(median)}</div>
        <div className="bg-bg rounded-lg p-2"><div className="text-[11px] text-muted">On chain now</div>{feed ? usd(feed.value) : "–"}
          {feed && Math.round(feed.value * 1e6) === Math.round(median * 1e6) && <span className="text-up text-xs"> ✓ match</span>}</div>
      </div>
      <p className="text-[11px] text-muted">
        5 council members, 3 needed. Each commits a hash, then reveals; commits close at the first reveal (no copying). A move over 5% pauses
        the feed until reviewed. Zillow is the main source; Realtor.com (asking prices) and FHFA (quarterly) are independent cross-checks.
      </p>
    </div>
  );
}
