"""Lenses: per-hex values for map colouring, from SA4 region statistics (2021 Census) and the world's land cover.

Region values are spread to hexes by the hex's 7 sample points (a hex straddling two regions mixes them, weighted by
the regions' population share in it). Population density is sharper than the regions: each city's people go to its
footprint hexes, and the rest of each region's people are spread evenly over its remaining hexes.
"""

from __future__ import annotations

import json
import math
from collections import Counter

from ..core.hexgrid import HexGrid
from ..core.paths import WEB_DATA
from ..core.store import load_interim, load_interim_payload, write_web
from .au import METRICS, Geo, interior_point, region_values
from .cities import nearest_free_land

REQUIRES = ["_world", "abs_asgs", "abs_census", "cities.json"]
PRODUCES = ["lenses.json"]

GROUPS = [
    {"id": "people", "name": "People", "name_zh": "人口"},
    {"id": "prosperity", "name": "Prosperity", "name_zh": "繁榮"},
    {"id": "knowledge", "name": "Knowledge", "name_zh": "知識"},
    {"id": "life", "name": "Daily life", "name_zh": "日常生活"},
    {"id": "land", "name": "Land", "name_zh": "土地"},
]
DOMAIN_NOTE = " Colours span the 2nd–98th percentile of hexes; values beyond are drawn at the end colours."
DOMAIN_NOTE_ZH = "顏色涵蓋各格第 2 至第 98 百分位，超出範圍的值以兩端顏色顯示。"
REGION_NOTE = "Values are SA2-area averages (suburbs and towns); a large outback area shows one value across its hexes."
REGION_NOTE_ZH = "數值為 SA2 地區（郊區與城鎮）平均；大型內陸地區的格子顯示同一數值。"

LAND_LENSES = {
    "forest": (["forest"], {"name": "Forest", "name_zh": "森林", "icon": "l-forest", "emoji": "🌳",
                            "ramp": ["#0b1f0f", "#14401c", "#1f6b2b", "#3a9443", "#7fc07a", "#d5efcd"],
                            "description": "Share of the hex's land under forest or woodland (tree cover).",
                            "description_zh": "格內被森林或林地（樹冠覆蓋）覆蓋的土地比例。"}),
    "farmland": (["crop", "pasture"], {"name": "Farmland", "name_zh": "農地", "icon": "l-farmland", "emoji": "🚜",
                                       "ramp": ["#141d05", "#2f4510", "#557019", "#84a02a", "#b8cf55", "#eef7b8"],
                                       "description": "Share of the hex's land in crops or improved pasture.",
                                       "description_zh": "格內作為農作物或改良牧草地的土地比例。"}),
    "outback": (["shrub", "grass"], {"name": "Scrub & grassland", "name_zh": "灌叢與草原", "icon": "l-farmland", "emoji": "🌾",
                                     "ramp": ["#1a1206", "#46300f", "#7a5519", "#b0812a", "#d9b25a", "#f7e7b4"],
                                     "description": "Share of the hex's land that is shrubland, spinifex or native grassland.",
                                     "description_zh": "格內為灌木林、三齒稃草（spinifex）或原生草原的土地比例。"}),
    "developed": (["developed"], {"name": "Built-up", "name_zh": "建成區", "icon": "l-developed", "emoji": "🏙️",
                                  "ramp": ["#121218", "#2c2c3c", "#4b4b66", "#727294", "#a3a3c2", "#e2e2f0"],
                                  "description": "Share of the hex's land that is built up (urban and other artificial surfaces).",
                                  "description_zh": "格內為建成區（都市及其他人工地表）的土地比例。"}),
}


def nice(v: float, up: bool) -> float:
    if v == 0:
        return 0
    mag = 10 ** (math.floor(math.log10(abs(v))) - 1)
    return round((math.ceil if up else math.floor)(v / mag) * mag, 10)


def percentile_domain(values, log):
    vals = sorted(v for v in values if v is not None and (v > 0 or not log))
    if not vals:
        return None
    lo, hi = vals[int(0.02 * (len(vals) - 1))], vals[int(0.98 * (len(vals) - 1))]
    lo, hi = nice(lo, False), nice(hi, True)
    return [lo, hi] if hi > lo else [lo, nice(vals[-1], True)]


def build() -> None:
    world = load_interim("_world")
    census_p = load_interim_payload("abs_census")
    census = census_p["data"]
    cities = json.loads((WEB_DATA / "cities.json").read_text())
    grid = HexGrid(**world["grid"])
    owner, samples = world["owner"], world["county_samples"]
    regions = world["counties"]
    hex_area = 1.5 * math.sqrt(3) * grid.radius**2

    recs = [census["SA2"].get(g, {}) for g in regions]
    pop = [r.get("G01.Tot_P_P") or 0 for r in recs]
    vals = [region_values(r) for r in recs]
    hits = Counter(k for s in samples for k in s if k >= 0)
    # Small areas (inner suburbs) that no sample point hits join the hex at their interior point, as an extra sample.
    geo = Geo(world)
    asgs = {r["geoid"]: r for r in load_interim("abs_asgs")["sa2"]}
    samples = [list(s) for s in samples]
    attached = 0
    for k, g in enumerate(regions):
        if hits[k] or not pop[k] or g not in asgs:
            continue
        x, y = interior_point(geo.shape(asgs[g]["rings"]))
        c = grid.cell_at(x, y)
        if c < 0 or not samples[c]:
            c = nearest_free_land(geo, x, y, set())
        if c is not None and c >= 0 and samples[c]:
            samples[c].append(k)
            hits[k] = 1
            attached += 1
    print(f"    {attached} small areas attached to the hex at their centre")

    # --- density: city people on footprints, the rest spread over the region's other hexes ---------------
    people = [0.0] * grid.size
    city_cells: dict[int, float] = {}
    region_city_people = Counter()
    for c in cities:
        foot = c["footprint"]
        share = c["population"] / len(foot)
        for cell in foot:
            city_cells[cell] = city_cells.get(cell, 0.0) + share
            smp = [x for x in samples[cell] if x >= 0]
            for k in smp:
                region_city_people[k] += share / len(smp)
    rest_hits = Counter(k for i, s in enumerate(samples) if i not in city_cells for k in s if k >= 0)
    for i, s in enumerate(samples):
        if not s:
            continue
        p = city_cells.get(i, 0.0)
        if i not in city_cells:
            for k, n in Counter(x for x in s if x >= 0).items():
                rest = max(0.0, pop[k] - region_city_people[k])
                if rest_hits[k]:
                    p += rest * n / rest_hits[k]
        people[i] = p
    # Regions whose city people sit in a neighbouring region's hexes would be counted twice: scale the
    # non-city hexes so the map's total matches the Census.
    city_total = sum(city_cells.values())
    rest_total = sum(people[i] for i in range(grid.size) if i not in city_cells)
    if rest_total > 0:
        f = max(0.0, sum(pop) - city_total) / rest_total
        for i in range(grid.size):
            if i not in city_cells:
                people[i] *= f
    density = [round(people[i] / hex_area, 2) if samples[i] else None for i in range(grid.size)]
    total = sum(people)
    print(f"    people on hexes {total:,.0f} of {sum(pop):,.0f} in mapped regions")

    lenses = [{
        "id": "density", "group": "people", "name": "Population", "name_zh": "人口密度", "icon": "l-people", "emoji": "👥",
        "unit": "people / km²", "unit_zh": "人／平方公里", "format": "int", "scale": "log",
        "ramp": ["#1b1035", "#4b2377", "#9a3b8a", "#e0645e", "#f9b24a", "#fff3a8"], "higher_is": "neutral",
        "source": "abs_census",
        "description": "Residents per km² (2021 Census). Each city's people are spread over its urban hexes; the rest of "
        "each SA2 area's people over its other hexes.",
        "description_zh": "每平方公里居民數（2021 年人口普查）。城市人口分配到其都市格，其餘 SA2 地區人口平均分配到區域內其他格。",
        "values": density,
    }]
    for key, (_fn, lid, meta) in METRICS.items():
        values = [None] * grid.size
        for i, s in enumerate(samples):
            parts = Counter(x for x in s if x >= 0)
            acc = wsum = 0.0
            for k, n in parts.items():
                v = vals[k][key]
                if v is None:
                    continue
                w = pop[k] * n / hits[k] if hits[k] else 0
                acc += v * w
                wsum += w
            if wsum:
                v = acc / wsum
                values[i] = round(v, 4) if meta["format"] == "pct" else round(v, 1 if v < 1000 else 0)
        lenses.append({"id": lid, **meta, "source": "abs_census", "values": values,
                       "note": REGION_NOTE, "note_zh": REGION_NOTE_ZH})

    pct, cover = world.get("pct"), world.get("cover")
    if pct:
        for lid, (keys, meta) in LAND_LENSES.items():
            values = [round(sum(pct[k][i] for k in keys) / 100, 2) if owner[i] >= 0 and cover[i] else None
                      for i in range(grid.size)]
            lenses.append({"id": lid, "group": "land", **meta, "unit": "share of land", "unit_zh": "占土地比例",
                           "format": "pct", "scale": "linear", "higher_is": "neutral", "source": "land_cover",
                           "values": values})

    for lens in lenses:
        lens["domain"] = percentile_domain(lens["values"], lens["scale"] == "log")
        lens["description"] += DOMAIN_NOTE
        if "description_zh" in lens:
            lens["description_zh"] += DOMAIN_NOTE_ZH
    groups = [g for g in GROUPS if any(l["group"] == g["id"] for l in lenses)]
    write_web("lenses.json", {"vintage": census_p.get("vintage") or "2021 Census", "groups": groups, "lenses": lenses})
