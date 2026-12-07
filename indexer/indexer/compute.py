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
import os
import statistics
import sys
import time
import urllib.request
from pathlib import Path

from indexer.bundles import build_bundles
from indexer.simulated import build as build_simulated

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
    # oracle sources 2 and 3 (independent of Zillow)
    "realtor": ("https://econdata.s3-us-west-2.amazonaws.com/Reports/Core/RDC_Inventory_Core_Metrics_Metro_History.csv",
                "realtor_metro.csv"),
    "fhfa": ("https://www.fhfa.gov/hpi/download/quarterly_datasets/hpi_at_metro.csv", "fhfa_metro.csv"),
}

# Non-housing perps: monthly US series from FRED (BLS / Census). Optional: a failed download skips the
# tile instead of stopping the run. (id, name, unit, max monthly move in bps for the oracle guard)
MACRO = {
    "CUSR0000SEFV": ("US-EATOUT", "US food away from home (CPI)", "index", 500),
    "CUSR0000SETA02": ("US-USEDCAR", "US used cars & trucks (CPI)", "index", 1000),
    "CUSR0000SEHB": ("US-HOTEL", "US hotels & lodging (CPI)", "index", 1000),
    "CUSR0000SETG01": ("US-AIRFARE", "US airline fares (CPI)", "index", 1500),
    "APU000074714": ("US-GAS", "US regular gasoline", "USD/gallon", 2000),
    "APU0000708111": ("US-EGGS", "US eggs, grade A large", "USD/dozen", 4000),
    "APU000072610": ("US-POWER", "US electricity", "USD/kWh", 1000),
    "HOUST": ("US-STARTS", "US housing starts", "thousand units/yr", 2500),
}
MACRO_ATTRIBUTION = "U.S. Bureau of Labor Statistics / Census Bureau series {sid}, via FRED"


def fetch_optional(sid: str) -> dict | None:
    """Download one FRED series; on failure keep the last good file, or return None if there is none."""
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}"
    p = RAW / f"fred_{sid}.csv"
    if not p.exists() or os.environ.get("REFRESH"):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "blocks-indexer/0.1"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            if len(data) < 256 or not data.startswith(b"observation_date") and not data.startswith(b"DATE"):
                raise ValueError("not a FRED csv")
            tmp = p.with_suffix(".part"); tmp.write_bytes(data); tmp.replace(p)
        except Exception as e:  # noqa: BLE001
            print(f"WARNING macro {sid}: {e}", file=sys.stderr)
            if not p.exists():
                return None
    return {"url": url, "file": p.name, "sha256": sha256(p), "fetched_at": int(p.stat().st_mtime),
            "attribution": MACRO_ATTRIBUTION.format(sid=sid)}

# How many housing perps to list: the N largest US metros (Zillow SizeRank) with both ZHVI and ZORI.
N_PERP_METROS = 200
REGISTRY = Path(__file__).resolve().parents[1] / "registry.json"  # metro id → Zillow region, append-only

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
    "realtor": "Realtor.com Residential Data, metro median listing price (monthly)",
    "fhfa": "FHFA House Price Index, all-transactions, metro (quarterly)",
}


# ---------- 3-source oracle ----------
# Each council member reveals the value implied by ONE source; the chain takes the median.
#   member 0: Zillow ZHVI latest level (seasonally adjusted)
#   member 1: Zillow previous month × (1 + Realtor.com YoY trend as a monthly rate)
#   member 2: Zillow previous month × (1 + FHFA YoY trend as a monthly rate)
# YoY → monthly rate removes seasonality from listing prices, so all three are comparable.

def metro_key(name: str) -> str:
    """'Dallas-Fort Worth-Arlington, TX' / 'Dallas, TX' / 'Dallas-Plano-Irving, TX (MSAD)' -> 'dallas|TX'."""
    name = name.split(" (")[0]
    city, _, st = name.rpartition(", ")
    return f"{city.replace('/', '-').split('-')[0].strip().lower()}|{st.strip()[:2].upper()}"


def monthly_rate(yoy: float) -> float:
    return (1 + yoy) ** (1 / 12) - 1


def realtor_trends(path: Path) -> dict:
    """metro_key -> (latest month, YoY change of median listing price)."""
    by = {}
    with open(path, newline="") as f:
        rd = csv.DictReader(f)
        need = {"cbsa_title", "month_date_yyyymm", "median_listing_price"}
        if not need <= set(rd.fieldnames or []):
            raise RuntimeError(f"Realtor.com CSV columns changed: missing {need - set(rd.fieldnames or [])}")
        for row in rd:
            try:
                by.setdefault(metro_key(row["cbsa_title"]), {})[row["month_date_yyyymm"]] = float(row["median_listing_price"])
            except (ValueError, KeyError):
                pass
    out = {}
    for k, m in by.items():
        last = max(m)
        prev = str(int(last) - 100)
        if prev in m and m[prev] > 0:
            out[k] = (last, m[last] / m[prev] - 1)
    return out


def fhfa_trends(path: Path) -> dict:
    """metro_key -> (latest 'YYYYQn', YoY change of the HPI). First division wins for split metros."""
    by = {}
    with open(path, newline="") as f:
        for row in csv.reader(f):
            try:
                by.setdefault(metro_key(row[0]), {})[(int(row[2]), int(row[3]))] = float(row[4])
            except (ValueError, IndexError):
                pass
    out = {}
    for k, m in by.items():
        y, q = max(m)
        if (y - 1, q) in m:
            out[k] = (f"{y}Q{q}", m[(y, q)] / m[(y - 1, q)] - 1)
    return out


def oracle_values(home, region, realtor, fhfa, manifest):
    """The 3 council values (×1e6) for one metro, their sources and file hashes."""
    z_now, z_prev = home[-1][1], home[-2][1]
    vals, srcs, notes = [z_now], ["zhvi"], {}
    key = metro_key(region)
    for name, trend in (("realtor", realtor), ("fhfa", fhfa)):
        if key in trend:
            period, yoy = trend[key]
            vals.append(z_prev * (1 + monthly_rate(yoy)))
            srcs.append(name)
            notes[name] = {"period": period, "yoy_pct": round(100 * yoy, 2)}
        else:
            vals.append(z_now)          # source missing for this metro: member falls back to Zillow
            srcs.append("zhvi")
    ints = [int(round(v * 1_000_000)) for v in vals]
    return {
        "values": ints,
        "sources": srcs,
        "shas": [manifest[x]["sha256"] for x in srcs],
        "independent_sources": len(set(srcs)),
        "consensus": sorted(ints)[1],
        "trends": notes,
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
            # download to a temp file and rename: a failed or partial download never replaces the last good file
            tmp = p.with_suffix(p.suffix + ".part")
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "blocks-indexer/0.1"})
                with urllib.request.urlopen(req, timeout=120) as r:
                    data = r.read()
                if len(data) < 1024:
                    raise ValueError(f"only {len(data)} bytes")
                tmp.write_bytes(data)
                tmp.replace(p)
            except Exception as e:  # noqa: BLE001 — one dead source must not stop the other 200 tiles
                tmp.unlink(missing_ok=True)
                if not p.exists():
                    raise RuntimeError(f"{key}: download failed ({e}) and no previous file") from e
                print(f"WARNING {key}: download failed ({e}); keeping the previous file", file=sys.stderr)
        manifest[key] = {"url": url, "file": name, "sha256": sha256(p),
                         "fetched_at": int(p.stat().st_mtime), "attribution": ATTRIBUTION[key]}
    return manifest


def zillow_ranked(path: Path) -> list[tuple[int, str]]:
    """(SizeRank, RegionName) for every metro row with a latest value, biggest first."""
    with open(path, newline="") as f:
        r = csv.reader(f)
        h = next(r)
        if h[1:4] != ["SizeRank", "RegionName", "RegionType"]:
            raise RuntimeError(f"Zillow CSV columns changed in {path.name}: {h[:5]}")
        rows = [(int(row[1]), row[2]) for row in r if row[3] == "msa" and row[-1]]
    return sorted(rows)


def metro_code(region: str, used: set) -> str:
    """'Salt Lake City, UT' -> 'SALTLAKUT' (≤ 9 chars so 'R:<code>-HOME' fits the 16-byte feed id)."""
    city, st = region.rsplit(", ", 1)
    base = "".join(ch for ch in city.split("-")[0].upper() if ch.isalpha())[:7] + st[:2].upper()
    code, i = base, 1
    while code in used:
        code = base[:8] + str(i)
        i += 1
    used.add(code)
    return code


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

    # The 6 headline metros keep their short ids; then the next largest metros up to N_PERP_METROS.
    # REGISTRY is append-only: once a metro has a feed + perp on chain it keeps its id every month, even if
    # Zillow's ranking shifts (otherwise boundary metros would swap in and out and orphan their markets).
    with_rent = {name for _, name in zillow_ranked(RAW / "zori.csv")}
    metros = dict(METROS)
    if REGISTRY.exists():
        metros.update(json.loads(REGISTRY.read_text()))
    used = set(metros)
    rank = {name: r for r, name in zillow_ranked(RAW / "zhvi.csv")}
    for r, region in zillow_ranked(RAW / "zhvi.csv"):
        if len(metros) >= N_PERP_METROS:
            break
        if region in with_rent and region not in metros.values():
            metros[metro_code(region, used)] = region

    realtor = realtor_trends(RAW / "realtor_metro.csv")
    fhfa = fhfa_trends(RAW / "fhfa_metro.csv")
    REGISTRY.write_text(json.dumps(metros, indent=1))
    delisted = []
    for code, region in metros.items():
        try:
            home = zillow_series(RAW / "zhvi.csv", region)
            rent = zillow_series(RAW / "zori.csv", region)
        except KeyError:
            # Zillow dropped the series: no new print (its open markets void after the grace period on chain)
            delisted.append(code)
            continue
        rent_by_d = dict(rent)
        y = int(round(rent[-1][1] * 12 / home[-1][1] * 10_000))
        orc = oracle_values(home, region, realtor, fhfa, manifest)
        t = tile(f"{code}-HOME", f"{region} homes", "home", home, ["zhvi", "zori", "realtor", "fhfa"], manifest, y,
                 {"size_rank": rank.get(region), "oracle": orc, "zillow_level": home[-1][1]})
        # the on-chain value is the median of the 3 sources
        t["value"] = orc["consensus"]
        t["level"] = orc["consensus"] / 1_000_000
        tiles.append(t)
        histories[f"{code}-HOME"] = [{"d": d, "v": v, "yield_bps": round(rent_by_d[d] * 12 / v * 1e4) if d in rent_by_d else None}
                                     for d, v in home]
        if code in METROS:  # rent tiles only for the headline metros
            tiles.append(tile(f"{code}-RENT", f"{region} rents", "rent", rent, "zori", manifest, None,
                              {"note": "monthly rent, USD"}))
            histories[f"{code}-RENT"] = [{"d": d, "v": v} for d, v in rent]

    if delisted:
        print(f"WARNING: no Zillow data for {len(delisted)} registered metros: {', '.join(delisted)}", file=sys.stderr)
    # fail loudly if a source silently stopped matching (e.g. renamed metros): the oracle needs 3 sources
    homes = [t for t in tiles if t["kind"] == "home" and "oracle" in t]
    three = sum(t["oracle"]["independent_sources"] >= 3 for t in homes)
    if three < 0.9 * len(homes) and not os.environ.get("ALLOW_FEWER_SOURCES"):
        raise RuntimeError(f"only {three}/{len(homes)} metros have 3 independent sources (set ALLOW_FEWER_SOURCES=1 to publish anyway)")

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

    for sid, (tid, name, unit, max_move) in MACRO.items():
        src = fetch_optional(sid)
        if src is None:
            continue
        series = fred_series(RAW / src["file"])
        if len(series) < 13:
            continue
        manifest[f"fred_{sid}"] = src
        tiles.append(tile(tid, name, "macro", series, f"fred_{sid}", manifest, unit=unit,
                          extra={"max_move_bps": max_move}))
        histories[tid] = [{"d": d, "v": v} for d, v in series]

    for key, tid, name, cur in (("lisbon", "LISBON-STAY", "Lisbon Airbnb", "EUR"),
                                ("austin_stay", "AUSTIN-STAY", "Austin Airbnb", "USD")):
        s = airbnb_snapshot(RAW / SOURCES[key][1])
        snap_date = SOURCES[key][0].split("/")[-3]
        tiles.append(tile(tid, name, "stay", [(snap_date, s["median_nightly"])], key, manifest, unit=f"{cur}/night",
                          extra={"listings": s["listings"],
                                 "demand_proxy_pct": round(100 * s["unavailable_share"], 1),
                                 "note": "demand proxy = share of next 365 nights not available (booked OR host-blocked)"}))
        histories[tid] = [{"d": snap_date, "v": s["median_nightly"]}]

    # SIMULATED tiles (no network): seeded random walks, labelled kind="simulated" / label="SIMULATED"
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "history").mkdir(exist_ok=True)
    tiles += build_simulated(OUT)

    # HOUSE = LAND + STRUCTURE + RENT: HOME vs RENT-implied value per metro (index only, see bundles.py)
    bundles = build_bundles(tiles)
    (OUT / "bundles.json").write_text(json.dumps({"generated_at": int(time.time()),
                                                  "formula": "gap_bps = (home_value / (rent_monthly*12/yield_target) - 1) * 1e4",
                                                  "bundles": bundles}, indent=2))
    (OUT / "tiles.json").write_text(json.dumps({"generated_at": int(time.time()), "tiles": tiles}, indent=2))
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2))
    for tid, h in histories.items():
        (OUT / "history" / f"{tid}.json").write_text(json.dumps(h))
    return tiles


if __name__ == "__main__":
    for t in compute("--refresh" in sys.argv):
        y = f"{t['yield_bps']/100:.2f}%" if t["yield_bps"] else "-"
        print(f"{t['id']:13} {t['as_of']}  {t['level']:>14,.2f} {t['unit']:<18} yoy {t['yoy_pct']}%  yield {y}")
