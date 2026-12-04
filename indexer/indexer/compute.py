"""BLOCKS indexer: real public data -> tile values, rental yields, histories.

Pure standard library (no pandas) so it runs anywhere:
    python3 -m indexer.compute            # fetch (if missing) + compute -> out/
    python3 -m indexer.compute --refresh  # re-download sources

Outputs
    out/tiles.json            latest value per tile, with source URL + sha256
    out/history/<TILE>.json   full monthly series (for charts and REPLAY mode)
    out/manifest.json         every source file, sha256, fetch time

Value conventions (must match the chain):
    value      = index level × 1e6 (u64). For *-HOME / *-RENT tiles the level is dollars.
    yield_bps  = rent×12 ÷ home value × 1e4, for metros where both exist.
"""
from __future__ import annotations

import csv
import gzip
import hashlib
import json
import statistics
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "indexer" / "out"

SOURCES = {
    "zhvi": ("https://files.zillowstatic.com/research/public_csvs/zhvi/"
             "Metro_zhvi_uc_sfrcondo_tier_0.33_0.67_sm_sa_month.csv", "zhvi.csv"),
    "zori": ("https://files.zillowstatic.com/research/public_csvs/zori/"
             "Metro_zori_uc_sfrcondomfr_sm_month.csv", "zori.csv"),
    "csushp": ("https://fred.stlouisfed.org/graph/fredgraph.csv?id=CSUSHPINSA", "csushp.csv"),
    "dining": ("https://fred.stlouisfed.org/graph/fredgraph.csv?id=RSFSDP", "food_sales.csv"),
    "lisbon": ("https://data.insideairbnb.com/portugal/lisbon/lisbon/2026-09-19/data/listings.csv.gz", "lisbon.csv.gz"),
    "austin_stay": ("https://data.insideairbnb.com/united-states/tx/austin/2026-09-17/data/listings.csv.gz", "austin.csv.gz"),
}

METROS = {
    "MIAMI": "Miami, FL",
    "NYC": "New York, NY",
    "AUSTIN": "Austin, TX",
    "SF": "San Francisco, CA",
    "LA": "Los Angeles, CA",
    "PHX": "Phoenix, AZ",
}

ATTRIBUTION = {
    "zhvi": "Zillow Home Value Index (ZHVI), Zillow Research",
    "zori": "Zillow Observed Rent Index (ZORI), Zillow Research",
    "csushp": "S&P CoreLogic Case-Shiller U.S. National HPI, via FRED",
    "dining": "Advance Retail Sales: Food Services and Drinking Places, via FRED",
    "lisbon": "Inside Airbnb (CC BY 4.0), Lisbon snapshot",
    "austin_stay": "Inside Airbnb (CC BY 4.0), Austin snapshot",
}


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch(refresh: bool) -> dict:
    RAW.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for key, (url, name) in SOURCES.items():
        p = RAW / name
        if refresh or not p.exists():
            print(f"fetch {key} …", file=sys.stderr)
            req = urllib.request.Request(url, headers={"User-Agent": "blocks-indexer/0.1"})
            with urllib.request.urlopen(req, timeout=120) as r, open(p, "wb") as f:
                f.write(r.read())
        manifest[key] = {"url": url, "file": name, "sha256": sha256(p),
                         "fetched_at": int(p.stat().st_mtime), "attribution": ATTRIBUTION[key]}
    return manifest


def zillow_series(path: Path, region: str) -> list[tuple[str, float]]:
    with open(path, newline="") as f:
        r = csv.reader(f)
        header = next(r)
        for row in r:
            if row[2] == region:
                return [(header[i], float(row[i])) for i in range(5, len(row)) if row[i]]
    raise KeyError(region)


def fred_series(path: Path) -> list[tuple[str, float]]:
    out = []
    with open(path, newline="") as f:
        r = csv.reader(f)
        next(r)
        for d, v in r:
            if v not in ("", "."):
                out.append((d, float(v)))
    return out


def airbnb_snapshot(path: Path) -> dict:
    csv.field_size_limit(10**9)
    prices, unavail = [], []
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            try:
                prices.append(float(row["price"].replace("$", "").replace(",", "")))
            except (ValueError, KeyError):
                pass
            try:
                unavail.append(1 - int(row["availability_365"]) / 365)
            except (ValueError, KeyError):
                pass
    return {"listings": len(prices), "median_nightly": statistics.median(prices),
            "unavailable_share": statistics.mean(unavail)}


def pct(a: float, b: float) -> float:
    return round(100 * (a / b - 1), 2)


def tile(tile_id, name, kind, series, src, manifest, yield_bps=None, extra=None, unit="USD"):
    last_d, last_v = series[-1]
    t = {
        "id": tile_id,
        "name": name,
        "kind": kind,
        "unit": unit,
        "as_of": last_d,
        "level": last_v,
        "value": int(round(last_v * 1_000_000)),
        "mom_pct": pct(last_v, series[-2][1]) if len(series) > 1 else None,
        "yoy_pct": pct(last_v, series[-13][1]) if len(series) > 12 else None,
        "yield_bps": yield_bps,
        "source": {k: manifest[k] for k in (src if isinstance(src, list) else [src])},
    }
    if extra:
        t.update(extra)
    return t


def compute(refresh: bool = False) -> list[dict]:
    manifest = fetch(refresh)
    tiles, histories = [], {}

    for code, region in METROS.items():
        home = zillow_series(RAW / "zhvi.csv", region)
        rent = zillow_series(RAW / "zori.csv", region)
        rent_by_d = dict(rent)
        y = int(round(rent[-1][1] * 12 / home[-1][1] * 10_000))
        tiles.append(tile(f"{code}-HOME", f"{region} homes", "home", home, ["zhvi", "zori"], manifest, y))
        tiles.append(tile(f"{code}-RENT", f"{region} rents", "rent", rent, "zori", manifest, None,
                          {"note": "monthly rent, USD"}))
        histories[f"{code}-HOME"] = [{"d": d, "v": v, "yield_bps": round(rent_by_d[d] * 12 / v * 1e4) if d in rent_by_d else None}
                                     for d, v in home]
        histories[f"{code}-RENT"] = [{"d": d, "v": v} for d, v in rent]

    cs = fred_series(RAW / "csushp.csv")
    # National rental yield from Zillow's "United States" rows → US-HOME gets a housing perp too.
    us_home = zillow_series(RAW / "zhvi.csv", "United States")
    us_rent = zillow_series(RAW / "zori.csv", "United States")
    us_y = int(round(us_rent[-1][1] * 12 / us_home[-1][1] * 10_000))
    tiles.append(tile("US-HOME", "US national (Case-Shiller)", "home", cs, ["csushp", "zhvi", "zori"], manifest, us_y,
                      unit="index", extra={"yield_note": "US ZORI×12 ÷ US ZHVI (Zillow, same month)"}))
    histories["US-HOME"] = [{"d": d, "v": v} for d, v in cs]

    dn = fred_series(RAW / "food_sales.csv")
    tiles.append(tile("US-DINING", "US restaurants & bars sales", "restaurant", dn, "dining", manifest,
                      unit="USD millions/month"))
    histories["US-DINING"] = [{"d": d, "v": v} for d, v in dn]

    for key, tid, name, cur in (("lisbon", "LISBON-STAY", "Lisbon Airbnb", "EUR"),
                                ("austin_stay", "AUSTIN-STAY", "Austin Airbnb", "USD")):
        s = airbnb_snapshot(RAW / SOURCES[key][1])
        snap_date = SOURCES[key][0].split("/")[-3]
        tiles.append(tile(tid, name, "stay", [(snap_date, s["median_nightly"])], key, manifest, unit=f"{cur}/night",
                          extra={"listings": s["listings"],
                                 "demand_proxy_pct": round(100 * s["unavailable_share"], 1),
                                 "note": "demand proxy = share of next 365 nights not available (booked OR host-blocked)"}))
        histories[tid] = [{"d": snap_date, "v": s["median_nightly"]}]

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "history").mkdir(exist_ok=True)
    (OUT / "tiles.json").write_text(json.dumps({"generated_at": int(time.time()), "tiles": tiles}, indent=2))
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2))
    for tid, h in histories.items():
        (OUT / "history" / f"{tid}.json").write_text(json.dumps(h))
    return tiles


if __name__ == "__main__":
    for t in compute("--refresh" in sys.argv):
        y = f"{t['yield_bps']/100:.2f}%" if t["yield_bps"] else "-"
        print(f"{t['id']:13} {t['as_of']}  {t['level']:>14,.2f} {t['unit']:<18} yoy {t['yoy_pct']}%  yield {y}")
