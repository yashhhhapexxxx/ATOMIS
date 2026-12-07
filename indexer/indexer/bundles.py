"""Bundles: HOUSE = LAND + STRUCTURE + RENT (index only, no on-chain state).

Parts are the existing perps, nothing new is created on chain:
    HOUSE = <METRO>-HOME   Zillow ZHVI level (the oracle consensus value)   -> value of the whole bundle
    RENT  = <METRO>-RENT   Zillow ZORI monthly rent                         -> income stream of the bundle

Yield uses the same definition as yield_bps everywhere in the repo: yield = rent×12 ÷ value.
    yield_target   = HOME yield_bps ÷ 1e4 (the market's rent yield, same month as the rent)
    implied_value  = rent_monthly×12 ÷ yield_target
    gap_bps        = (home_value ÷ implied_value − 1) × 1e4
    gap > 0  → HOUSE is the richer leg, RENT is the cheaper leg
    gap < 0  → HOUSE is the cheaper leg, RENT is the richer leg
Only metros with both a HOME and a RENT tile get a bundle (the headline metros).
"""
from __future__ import annotations


def build_bundles(tiles: list[dict]) -> list[dict]:
    by_id = {t["id"]: t for t in tiles}
    out = []
    for t in tiles:
        if t.get("kind") != "home" or not t["id"].endswith("-HOME") or not t.get("yield_bps"):
            continue
        code = t["id"][: -len("-HOME")]
        rent = by_id.get(f"{code}-RENT")
        if rent is None:
            continue
        home_value = t["level"]
        rent_monthly = rent["level"]
        yield_target = t["yield_bps"] / 1e4
        implied = rent_monthly * 12 / yield_target
        out.append({
            "metro": code,
            "as_of": t["as_of"],
            "home_value": round(home_value, 2),
            "rent_monthly": round(rent_monthly, 2),
            "yield_target_bps": t["yield_bps"],
            "implied_value": round(implied, 2),
            "gap_bps": round((home_value / implied - 1) * 1e4),
            "parts": {"HOUSE": t["id"], "RENT": rent["id"]},
        })
    return out
