"""BLOCKS backtest on real history: what would users, owners and forecasters have earned?

    python3 -m indexer.backtest          -> indexer/out/backtest.json  (+ prints a summary)

Inputs (all real, all public):
    indexer/out/history/<METRO>-HOME.json   Zillow ZHVI monthly level (2000-2026) + Zillow rent yield (2015+)
    data/raw/tbill_avg.json                 US Treasury, average interest rate on Treasury Bills (monthly, 2001+)

Perp model = the on-chain formula with a balanced book (no skew premium):
    monthly funding received by a long = (rent_yield − cash_rate) / 12  on the position's notional
    PnL = notional × (P_t / P_entry − 1);  taker fee 5 bps on open and on close
    liquidation: if equity < 10% of notional, the position is closed (counted as a total loss of the remaining equity,
    which is harsher than the program's 25% partial steps, so results are conservative)
Before 2015 there is no rent data: carry uses the metro's first observed yield (2015) and is labelled as an assumption.
"""
from __future__ import annotations

import json
import statistics as st
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HIST = ROOT / "indexer" / "out" / "history"
OUT = ROOT / "indexer" / "out"
FEE = 0.0005
MAINT = 0.10


def load():
    tiles = json.loads((OUT / "tiles.json").read_text())["tiles"]
    metros = [t for t in tiles if t["kind"] == "home" and t.get("oracle")]
    cash = {r["record_date"][:7]: float(r["avg_interest_rate_amt"]) / 100
            for r in json.loads((ROOT / "data/raw/tbill_avg.json").read_text())["data"]}
    series = {}
    for t in metros:
        h = json.loads((HIST / f"{t['id']}.json").read_text())
        first_y = next((p["yield_bps"] for p in h if p.get("yield_bps")), None)
        series[t["id"]] = {"name": t["name"].replace(" homes", ""), "rank": t.get("size_rank"),
                           "pts": [(p["d"][:7], p["v"], p.get("yield_bps"), first_y) for p in h]}
    return series, cash


def carry_month(y_bps, first_y, cash_rate):
    y = (y_bps if y_bps else first_y or 0) / 10_000
    return (y - cash_rate) / 12


def run_long(pts, cash, lev=1.0, short=False):
    """Hold a constant-notional perp from pts[0] to pts[-1]. Returns (return on collateral, liquidated?, months)."""
    coll = 1.0
    size = coll * lev
    p0 = pts[0][1]
    eq_paid = -size * FEE
    funding = 0.0
    for d, p, y, fy in pts[1:]:
        c = cash.get(d)
        if c is None:
            continue
        f = carry_month(y, fy, c) * size
        funding += -f if short else f
        pnl = size * (p / p0 - 1) * (-1 if short else 1)
        eq = coll + eq_paid + funding + pnl
        if eq < MAINT * size:
            return -1.0, True, len(pts)
    pnl = size * (pts[-1][1] / p0 - 1) * (-1 if short else 1)
    eq = coll + eq_paid + funding + pnl - size * FEE
    return eq / coll - 1, False, len(pts)


def annualize(r, months):
    return (1 + r) ** (12 / max(1, months)) - 1 if r > -1 else -1.0


def pct(x, d=2):
    return round(100 * x, d)


def main():
    series, cash = load()
    out = {"metros": len(series), "cash_source": "US Treasury avg interest rate on Treasury Bills (fiscaldata.treasury.gov)",
           "assumptions": ["balanced book: no skew premium in funding", "5 bps taker fee on open and close",
                           "liquidation = full loss of remaining equity (stricter than on-chain 25% steps)",
                           "pre-2015 rent yield = the metro's first observed (2015) yield"]}

    # ---- S1/S2: hold a long through the whole rent-data era (2015 -> latest) ----
    s1 = []
    for mid, s in series.items():
        pts = [p for p in s["pts"] if p[0] >= "2015-01" and p[0] in cash]
        if len(pts) < 24:
            continue
        r1, _, n = run_long(pts, cash, 1.0)
        rp = pts[-1][1] / pts[0][1] - 1
        r3, liq3, _ = run_long(pts, cash, 3.0)
        s1.append({"id": mid, "name": s["name"], "from": pts[0][0], "to": pts[-1][0], "price_only_pct": pct(rp),
                   "long1x_pct": pct(r1), "long1x_ann_pct": pct(annualize(r1, n)), "carry_pct": pct(r1 - rp),
                   "long3x_pct": pct(r3), "long3x_liquidated": liq3})
    s1.sort(key=lambda r: -r["long1x_pct"])
    out["hold_since_2015"] = {
        "n": len(s1), "window": f"{s1[0]['from']} → {s1[0]['to']}",
        "long1x_profitable": sum(r["long1x_pct"] > 0 for r in s1),
        "long1x_median_total_pct": st.median(r["long1x_pct"] for r in s1),
        "long1x_median_ann_pct": st.median(r["long1x_ann_pct"] for r in s1),
        "carry_added_median_pct": st.median(r["carry_pct"] for r in s1),
        "long3x_profitable": sum(r["long3x_pct"] > 0 for r in s1),
        "long3x_liquidated": sum(r["long3x_liquidated"] for r in s1),
        "long3x_median_total_pct": st.median(r["long3x_pct"] for r in s1),
        "best": s1[:10], "worst": s1[-5:],
    }

    # ---- S1b: the hard case: a long held from the 2006 peak month through 2012 (crash, pre-rent-data yields assumed) ----
    crash = []
    for mid, s in series.items():
        pts = [p for p in s["pts"] if "2006-06" <= p[0] <= "2012-12" and p[0] in cash]
        if len(pts) < 24:
            continue
        r1, _, _ = run_long(pts, cash, 1.0)
        r3, l3, _ = run_long(pts, cash, 3.0)
        crash.append((r1, r3, l3))
    out["hold_through_2006_crash"] = {
        "n": len(crash), "window": "2006-06 → 2012-12",
        "long1x_profitable": sum(r1 > 0 for r1, _, _ in crash), "long1x_median_pct": pct(st.median(r1 for r1, _, _ in crash)),
        "long3x_liquidated": sum(l3 for _, _, l3 in crash),
    }

    # ---- S3: every rolling 12-month window since 2015 (any entry month), 1x and 3x ----
    w1 = w3 = wins1 = wins3 = liq = 0
    rets1 = []
    for s in series.values():
        pts = [p for p in s["pts"] if p[0] >= "2015-01" and p[0] in cash]
        for i in range(0, len(pts) - 12):
            r1, _, _ = run_long(pts[i:i + 13], cash, 1.0)
            r3, l3, _ = run_long(pts[i:i + 13], cash, 3.0)
            w1 += 1; w3 += 1; wins1 += r1 > 0; wins3 += r3 > 0; liq += l3
            rets1.append(r1)
    out["rolling_12m_long"] = {"windows": w1, "long1x_profitable_pct": pct(wins1 / w1, 1), "long1x_median_pct": pct(st.median(rets1)),
                               "long3x_profitable_pct": pct(wins3 / w3, 1), "long3x_liquidated_pct": pct(liq / w3, 2)}

    # ---- S4: Owner Shield in the two real downturns ----
    def shield(peak_from, peak_to, trough_to):
        rows = []
        for mid, s in series.items():
            pts = [p for p in s["pts"] if p[0] in cash]
            pk = [p for p in pts if peak_from <= p[0] <= peak_to]
            if not pk:
                continue
            peak = max(pk, key=lambda p: p[1])
            after = [p for p in pts if peak[0] <= p[0] <= trough_to]
            trough = min(after, key=lambda p: p[1])
            if trough[1] >= peak[1] * 0.97:
                continue  # did not fall meaningfully
            window = [p for p in pts if peak[0] <= p[0] <= trough[0]]
            home = trough[1] / peak[1] - 1
            # the owner keeps the rent (rental income, or rent saved by living there): same yield the perp uses
            rent = sum((y if y else fy or 0) / 10_000 / 12 for _, _, y, fy in window[1:])
            r_short, liq_s, _ = run_long(window, cash, 1.0, short=True)
            rows.append({"id": mid, "name": s["name"], "peak": peak[0], "trough": trough[0], "home_price_pct": pct(home),
                         "owner_rent_pct": pct(rent), "home_pct": pct(home + rent),
                         "hedge_pct": pct(r_short), "hedged_total_pct": pct(home + rent + r_short), "hedge_liquidated": liq_s})
        rows.sort(key=lambda r: r["home_pct"])
        return {
            "metros_that_fell": len(rows),
            "median_price_fall_pct": st.median(r["home_price_pct"] for r in rows) if rows else None,
            "median_home_loss_pct": st.median(r["home_pct"] for r in rows) if rows else None,
            "median_hedged_pct": st.median(r["hedged_total_pct"] for r in rows) if rows else None,
            "worst_unhedged_pct": rows[0]["home_pct"] if rows else None,
            "hedged_better_than_unhedged": sum(r["hedged_total_pct"] > r["home_pct"] for r in rows),
            "hedge_kept_within_5pct": sum(abs(r["hedged_total_pct"]) <= 5 for r in rows),
            "examples": rows[:10],
        }
    # owner wealth = home price change + rent kept; hedged = that + 1x short perp (which pays rent − cash carry)
    out["shield_2006_crash"] = shield("2005-01", "2008-12", "2012-12")
    out["shield_2022_dip"] = shield("2022-01", "2022-12", "2024-12")

    # ---- S5: forecaster skill on "will the next print be up?" (train ≤2015, test 2016+) ----
    def moves(lo, hi):
        m = []
        for s in series.values():
            v = [p for p in s["pts"]]
            for i in range(2, len(v)):
                if lo <= v[i][0] <= hi:
                    prev_up = v[i - 1][1] > v[i - 2][1]
                    m.append((prev_up, v[i][1] > v[i - 1][1], v[i][1] / v[i - 1][1] - 1 >= 0.003))
        return m
    train, test = moves("2000-01", "2015-12"), moves("2016-01", "2099-12")
    p_up_after_up = sum(u for pu, u, _ in train if pu) / max(1, sum(pu for pu, _, _ in train))
    p_up_after_dn = sum(u for pu, u, _ in train if not pu) / max(1, sum(not pu for pu, _, _ in train))
    base = sum(u for _, u, _ in train) / len(train)
    brier = lambda ps: st.mean(ps)
    b_model = brier([((p_up_after_up if pu else p_up_after_dn) - u) ** 2 for pu, u, _ in test])
    b_base = brier([(base - u) ** 2 for _, u, _ in test])
    b_coin = brier([(0.5 - u) ** 2 for _, u, _ in test])
    hit = sum((pu == u) for pu, u, _ in test) / len(test)
    out["forecaster_skill"] = {
        "train_months": len(train), "test_months": len(test),
        "p_up_after_up": round(p_up_after_up, 3), "p_up_after_down": round(p_up_after_dn, 3),
        "momentum_hit_rate_out_of_sample_pct": pct(hit, 1),
        "brier_momentum": round(b_model, 4), "brier_base_rate": round(b_base, 4), "brier_coin_flip": round(b_coin, 4),
        "skill_vs_coin_pct": pct(1 - b_model / b_coin, 1),
        "note": "ZHVI is a smoothed index, so month-to-month direction is persistent; markets price this in, "
                "so the edge goes to forecasters who are better calibrated than the crowd, not to everyone.",
    }

    # ---- S6: LP (pool) returns. No historic order flow exists, so we replay real prices against assumed books:
    # longs fill the per-side cap (50% of LP capital); shorts = hedge_ratio × longs (homeowners hedging, bears).
    # On-chain rules: the LP is the counterparty to the NET position; the skew premium (κ=0.02, 50 bps mark premium,
    # 8h periods → ≈11%/yr at full skew) is paid by the crowded side; rent carry is paid to longs; 5 bps taker fee
    # on open and close for the crowded side (contrarian side waived), positions assumed to turn over once a year.
    KAPPA, PREM, PERIODS, CAP = 0.02, 0.005, 1095, 0.5

    def lp_book(pts, h):
        L, S = CAP, CAP * h
        net = L - S
        skew = (L - S) / (L + S)
        prem_y = skew * PREM * KAPPA * PERIODS
        p0, lp, worst, n = pts[0][1], 0.0, 0.0, 0
        for d, p, y, fy in pts[1:]:
            c = cash.get(d)
            if c is None:
                continue
            n += 1
            lp += net * prem_y / 12 - net * carry_month(y, fy, c) + 2 * FEE * L / 12
            worst = min(worst, lp - net * (p / p0 - 1))
        lp -= net * (pts[-1][1] / p0 - 1)
        return lp, worst, n, prem_y

    def lp_scenario(lo, hi):
        res = {}
        for h in (0.0, 0.25, 0.5, 1.0):
            rows, longs = [], []
            for mid, sr in series.items():
                pts = [q for q in sr["pts"] if lo <= q[0] <= hi and q[0] in cash]
                if len(pts) < 24:
                    continue
                lp, worst, n, prem_y = lp_book(pts, h)
                r1, _, _ = run_long(pts, cash, 1.0)
                rows.append((lp, worst, n))
                longs.append(annualize(r1 - prem_y * n / 12, n))
            res[f"shorts_{int(h * 100)}pct_of_longs"] = {
                "lp_median_ann_pct": pct(st.median(annualize(r[0], r[2]) for r in rows)),
                "lp_profitable": sum(r[0] > 0 for r in rows), "n": len(rows),
                "lp_worst_drawdown_pct": pct(min(r[1] for r in rows)),
                "long1x_median_ann_pct_after_premium": pct(st.median(longs)),
            }
        return res
    out["lp_pool"] = {
        "assumptions": "longs at the 50% side cap, shorts = ratio × longs; κ=0.02 skew premium, rent carry, 5 bps fees, "
                       "1 turnover/yr; liquidation income and mark-premium entry income ignored (conservative). "
                       "Order flow is ASSUMED: no history exists for this market.",
        "boom_2015_2026": lp_scenario("2015-01", "2099-12"),
        "crash_2006_2012": lp_scenario("2006-06", "2012-12"),
    }

    (OUT / "backtest.json").write_text(json.dumps(out, indent=2))
    h, r, f = out["hold_since_2015"], out["rolling_12m_long"], out["forecaster_skill"]
    print(f"S1 hold {h['window']}: 1x long profitable in {h['long1x_profitable']}/{h['n']} metros, median {h['long1x_median_total_pct']}% "
          f"({h['long1x_median_ann_pct']}%/yr), carry added {h['carry_added_median_pct']}pp; 3x profitable {h['long3x_profitable']}, liquidated {h['long3x_liquidated']}")
    print(f"S3 rolling 12m: {r['windows']} windows, 1x profitable {r['long1x_profitable_pct']}%, median {r['long1x_median_pct']}%; "
          f"3x profitable {r['long3x_profitable_pct']}%, liquidated {r['long3x_liquidated_pct']}%")
    c = out["hold_through_2006_crash"]
    print(f"S1b hold {c['window']}: 1x long profitable in {c['long1x_profitable']}/{c['n']}, median {c['long1x_median_pct']}%; 3x liquidated {c['long3x_liquidated']}")
    for k in ("shield_2006_crash", "shield_2022_dip"):
        s = out[k]
        print(f"S4 {k}: {s['metros_that_fell']} metros fell; median price {s['median_price_fall_pct']}%, owner incl. rent {s['median_home_loss_pct']}% "
              f"→ hedged {s['median_hedged_pct']}%; worst {s['worst_unhedged_pct']}%; hedge better in {s['hedged_better_than_unhedged']}; within ±5%: {s['hedge_kept_within_5pct']}")
    print(f"S5 forecasting (out of sample {f['test_months']} metro-months): momentum hit {f['momentum_hit_rate_out_of_sample_pct']}%, "
          f"Brier {f['brier_momentum']} vs coin {f['brier_coin_flip']} (skill {f['skill_vs_coin_pct']}%)")
    _print_lp(out)


def _print_lp(out):
    for k, v in out["lp_pool"].items():
        if k == "assumptions":
            continue
        print(f"S6 LP {k}: " + " | ".join(f"{h.split('_')[1]} shorts: LP {x['lp_median_ann_pct']}%/yr ({x['lp_profitable']}/{x['n']} up, "
                                          f"worst dd {x['lp_worst_drawdown_pct']}%), long {x['long1x_median_ann_pct_after_premium']}%/yr"
                                          for h, x in v.items()))


if __name__ == "__main__":
    main()
