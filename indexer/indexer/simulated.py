"""SIMULATED tiles: seeded random walks with monthly steps and seasonality. NOT market data.

Used for sectors with no free public feed wired into this repo (restaurant foot traffic, office occupancy,
Airbnb occupancy x nightly rate). Every tile is written with kind="simulated" and label="SIMULATED", and its
source has url=None. The series file is hashed (sha256) so anyone can regenerate it from indexer/simulated.json
and check the hash. Deterministic: no network, no clock, no global RNG state.
"""
from __future__ import annotations

import calendar
import hashlib
import json
import math
import random
from pathlib import Path

CONFIG = Path(__file__).resolve().parents[1] / "simulated.json"
CONFIG_REL = "indexer/simulated.json"


def _rng(seed: str, tile_id: str, stream: str) -> random.Random:
    h = hashlib.sha256(f"{seed}|{tile_id}|{stream}".encode()).digest()
    return random.Random(int.from_bytes(h[:8], "big"))


def _gauss(rng: random.Random) -> float:
    # Box-Muller on random() only, so the draws do not depend on the Python version's gauss() implementation
    u1 = 1.0 - rng.random()
    u2 = rng.random()
    return math.sqrt(-2 * math.log(u1)) * math.cos(2 * math.pi * u2)


def _months(start: str, end: str) -> list[tuple[int, int]]:
    y, m = map(int, start.split("-"))
    ey, em = map(int, end.split("-"))
    out = []
    while (y, m) <= (ey, em):
        out.append((y, m))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def _walk(rng: random.Random, months, base: float, drift_pct_yr: float, vol_pct_mo: float,
          season_amp_pct: float, peak_month: int) -> list[float]:
    """Geometric random walk (monthly steps) times a cosine seasonal factor that peaks in peak_month."""
    out, s = [], base
    for i, (_, m) in enumerate(months):
        if i:
            s *= math.exp(drift_pct_yr / 100 / 12 + vol_pct_mo / 100 * _gauss(rng))
        season = 1 + season_amp_pct / 100 * math.cos(2 * math.pi * (m - peak_month) / 12)
        out.append(s * season)
    return out


def _month_end(y: int, m: int) -> str:
    return f"{y:04d}-{m:02d}-{calendar.monthrange(y, m)[1]:02d}"


def _pct(a: float, b: float) -> float:
    return round(100 * (a / b - 1), 2)


def build(out_dir: Path) -> list[dict]:
    """Write out_dir/history/<ID>.json for every simulated tile and return their tiles.json entries."""
    cfg = json.loads(CONFIG.read_text())
    seed = cfg["seed"]
    months = _months(cfg["start"], cfg["end"])
    hist_dir = out_dir / "history"
    hist_dir.mkdir(parents=True, exist_ok=True)
    tiles = []
    for tid, c in cfg["tiles"].items():
        if c.get("sector") == "airbnb":
            # occupancy (share of nights booked, bounded) × nightly rate, each its own seeded walk
            o = c["occupancy"]
            occ = [min(o["max"], max(o["min"], x)) for x in _walk(_rng(seed, tid, "occ"), months, o["base"], 0.0,
                   o["vol_pct_mo"], o["season_amp_pct"], o["peak_month"])]
            r = c["rate"]
            rate = _walk(_rng(seed, tid, "rate"), months, r["base"], r["drift_pct_yr"], r["vol_pct_mo"],
                         r["season_amp_pct"], r["peak_month"])
            levels = [a * b for a, b in zip(occ, rate)]
        else:
            levels = _walk(_rng(seed, tid, "level"), months, c["base"], c["drift_pct_yr"], c["vol_pct_mo"],
                           c["season_amp_pct"], c["peak_month"])
        series = [{"d": _month_end(y, m), "v": round(v, 4)} for (y, m), v in zip(months, levels)]
        path = hist_dir / f"{tid}.json"
        path.write_text(json.dumps(series))
        sha = hashlib.sha256(path.read_bytes()).hexdigest()
        last_d, last_v = series[-1]["d"], series[-1]["v"]
        tiles.append({
            "id": tid,
            "name": c["name"],
            "kind": "simulated",
            "label": "SIMULATED",
            "sector": c["sector"],
            "unit": c["unit"],
            "as_of": last_d,
            "level": last_v,
            "value": int(round(last_v * 1_000_000)),
            "mom_pct": _pct(last_v, series[-2]["v"]),
            "yoy_pct": _pct(last_v, series[-13]["v"]) if len(series) > 12 else None,
            "yield_bps": None,
            "source": {"simulated": {
                "url": None,
                "file": f"history/{tid}.json",
                "sha256": sha,
                "attribution": "SIMULATED: seeded random walk, not market data",
                "config": CONFIG_REL,
                "seed": seed,
            }},
        })
    return tiles
