"""Cities = ABS Significant Urban Areas (SUA, 2021), placed inside their urban footprint.

Each city's economy comes from the 2021 Census GCP for its SUA; Gold is its state's GSP shared out by income (see
au.Gold). The footprint is the land hexes where at least 4 of the 7 sample points fall inside the SUA outline; the
banner cell is the footprint hex nearest the SUA's interior point (or the nearest free land hex). Growth comes from
ABS Estimated Resident Population when that optional source is built.
"""

from __future__ import annotations

import math
from collections import Counter

from ..core.store import load_interim, load_interim_payload, write_web
from .au import NATIONAL_CAPITAL_SUA, Geo, Gold, city_zh, interior_point, optional, optional_payload, short_name
from .yields import INDUSTRIES, INDUSTRIES_ZH, YIELDS, economy

REQUIRES = ["_world", "abs_asgs", "abs_census"]
PRODUCES = ["cities.json", "nation.json"]

FOOTPRINT_MAJORITY = 3
PEERS = 5
METRO_MIN_POP = 100_000
RANK_KEYS = ["population", "gdp", "gdp_per_capita", "growth"] + [y["key"] for y in YIELDS]
MAX_GROWTH = 0.25


def ring_search(grid, start, max_rings):
    seen, frontier = {start}, [start]
    yield 0, start
    for ring in range(1, max_rings + 1):
        nxt = []
        for c in frontier:
            for n in grid.neighbours(c):
                if n not in seen:
                    seen.add(n)
                    nxt.append(n)
                    yield ring, n
        frontier = nxt


def nearest_free_land(geo: Geo, x, y, taken, max_rings=6, prefer=None):
    start = geo.grid.cell_at(x, y)
    if start < 0:
        start = 0
    best = None
    for ring, c in ring_search(geo.grid, start, max_rings):
        if geo.owner[c] < 0 or c in taken:
            continue
        cx, cy = geo.grid.center(*geo.grid.col_row(c))
        score = (prefer is not None and c not in prefer, math.hypot(cx - x, cy - y))
        if best is None or score < best[0]:
            best = (score, c)
    return best[1] if best else None


def add_ranks(cities):
    def value(c, key):
        if key == "gdp_per_capita":
            return c["gdp"] / c["population"] if c.get("gdp") is not None and c.get("population") else None
        if key in ("population", "gdp", "growth"):
            return c.get(key)
        return c["yields"].get(key)

    for c in cities:
        c["ranks"] = {}
    for key in RANK_KEYS:
        have = sorted((c for c in cities if value(c, key) is not None), key=lambda c: -value(c, key))
        for r, c in enumerate(have, 1):
            c["ranks"][key] = r
        for c in cities:
            c["ranks"].setdefault(key, None)
    for i, c in enumerate(cities):
        lp = math.log(c["population"])
        near = sorted((abs(math.log(o["population"]) - lp), j) for j, o in enumerate(cities) if j != i)
        c["peers"] = [cities[j]["id"] for _, j in near[:PEERS]]


def growth_of(erp, geo_key, code, end_year):
    """(growth, pop_series) from the optional abs_erp interim: {geo: {code: {year: pop}}}."""
    if not erp:
        return None, None
    series = erp.get(geo_key, {}).get(code)
    if not series:
        return None, None
    base, end = series.get(str(erp["base_year"])), series.get(str(end_year))
    g = None
    if base and end:
        g = end / base - 1
        g = round(g, 4) if abs(g) <= MAX_GROWTH else None
    return g, {y: (round(v) if v is not None else None) for y, v in sorted(series.items())}


def build() -> None:
    world = load_interim("_world")
    asgs = load_interim("abs_asgs")
    census_payload = load_interim_payload("abs_census")
    census = census_payload["data"]
    gsp_payload = optional_payload("abs_gsp")
    gsp = gsp_payload["data"] if gsp_payload else None
    erp = optional("abs_erp")
    gold = Gold(census, gsp)
    geo = Geo(world)
    grid, owner = geo.grid, geo.owner
    states = world["states"]  # STE codes in world order
    abbr = {s["fips"]: s["abbr"] for s in asgs["states"]}
    end_year = erp["end_year"] if erp else None
    growth_years = [erp["base_year"], end_year] if erp else None

    ste_rings = {st["fips"]: st["rings"] for st in asgs["states"]}
    state_idx = geo.index([geo.shape(ste_rings[f]) for f in states], cell_km=100)
    urban = [u for u in asgs["urban"] if census["SUA"].get(u["code"], {}).get("G01.Tot_P_P")]
    shapes = [geo.shape(u["rings"]) for u in urban]
    idx = geo.index(shapes, cell_km=40)
    votes = geo.cell_votes(idx)
    feet: dict[int, set] = {}
    for cell, smp in enumerate(votes):
        for k, n in Counter(v for v in smp if v >= 0).items():
            if n >= FOOTPRINT_MAJORITY:
                feet.setdefault(k, set()).add(cell)
    # SA4 regions overlapping each SUA (by sample points of its footprint, or its interior point)
    region_of_cell = world["county"]
    region_ids = world["counties"]

    cities = []
    for k, u in enumerate(urban):
        rec = census["SUA"][u["code"]]
        x, y = interior_point(shapes[k])
        cells = feet.get(k, set())
        st = Counter(owner[c] for c in cells if owner[c] >= 0)
        if not st:
            c0 = grid.cell_at(x, y)
            if c0 >= 0 and owner[c0] >= 0:
                st[owner[c0]] = 1
        if not st:
            near = nearest_free_land(geo, x, y, set())
            st[owner[near]] = 1
        tot = sum(st.values())
        primary = state_idx.locate(x, y)  # the state under the SUA's interior point leads the list
        state_codes = [states[i] for i, _ in sorted(st.most_common(), key=lambda t: t[0] != primary)]
        if primary >= 0 and states[primary] not in state_codes:
            state_codes.insert(0, states[primary])
        shares = {states[i]: n / tot for i, n in st.items()}
        name = short_name(u["name"])
        g, series = growth_of(erp, "SUA", u["code"], end_year)
        econ = economy(rec, gold.area(rec, shares), gold.year)
        cities.append({
            "id": u["code"],
            "name": name,
            "name_zh": city_zh(name),
            "full": u["name"],
            "states": [abbr[s] for s in state_codes],
            "metro": (rec.get("G01.Tot_P_P") or 0) >= METRO_MIN_POP,
            "capital": u["name"] == NATIONAL_CAPITAL_SUA,
            "x": round(x, 1),
            "y": round(y, 1),
            "cell": -1,
            **econ,
            "growth": g,
            "growth_years": growth_years,
            "counties": sorted({region_ids[region_of_cell[c]] for c in cells if region_of_cell[c] >= 0}),
            "footprint": sorted(cells),
            "pop_series": series,
            "_k": k,
        })
    cities.sort(key=lambda c: -c["population"])

    taken: set[int] = set()
    for c in cities:
        foot = set(c["footprint"])
        cell = nearest_free_land(geo, c["x"], c["y"], taken, prefer=foot)
        if cell is None:
            cell = nearest_free_land(geo, c["x"], c["y"], set())
        taken.add(cell)
        c["cell"] = cell
        if cell not in foot:
            c["footprint"] = sorted(foot | {cell})
        if not c["counties"] and world["county"][cell] >= 0:
            c["counties"] = [region_ids[world["county"][cell]]]
        del c["_k"]
    add_ranks(cities)
    print(f"    {len(cities)} cities (SUA); {sum(c['metro'] for c in cities)} with ≥ {METRO_MIN_POP:,} people; "
          f"{sum(1 for c in cities if c['name_zh'])} with Chinese names; gold for {sum(c['gdp'] is not None for c in cities)}")

    nat_rec = census["AUS"].get("AUS") or next(iter(census["AUS"].values()))
    nation = economy(nat_rec, gold.nation(), gold.year)
    ng, nseries = growth_of(erp, "AUS", "AUS", end_year)
    nation["growth"] = ng
    nation["growth_years"] = growth_years
    nation["pop_series"] = nseries
    write_web("cities.json", cities)
    write_web("nation.json", {
        "vintage": census_payload.get("vintage") or "2021 Census",
        "year": census["year"],
        "gdp_vintage": gsp_payload.get("vintage") if gsp_payload else None,
        "currency": "AUD",
        "country": {"name": "Australia", "name_zh": "澳大利亞"},
        "nation": nation,
        "yields": YIELDS,
        "industries": INDUSTRIES,
        "industries_zh": INDUSTRIES_ZH,
        "gdp_industries": {},
    })
