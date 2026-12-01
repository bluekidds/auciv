"""counties.json: one row per SA2 area (the map's "counties"; ~2,400, grouped into SA4 regions), column-oriented, 2021 Census."""

from __future__ import annotations

import json
import math
from collections import Counter

from ..core.hexgrid import HexGrid
from ..core.paths import WEB_DATA
from ..core.store import load_interim, load_interim_payload, write_web
from .au import METRICS, Geo, interior_point, region_values

REQUIRES = ["_world", "abs_asgs", "abs_census", "cities.json"]
PRODUCES = ["counties.json"]

PCT_KEYS = ["forest", "crop", "pasture", "developed"]


def F(key, label, fmt, unit, desc, label_zh, desc_zh="", higher="neutral", source="abs_census"):
    return {"key": key, "label": label, "label_zh": label_zh, "format": fmt, "unit": unit, "higher_is": higher,
            "source": source, "description": desc, "description_zh": desc_zh or desc}


def build() -> None:
    world = load_interim("_world")
    asgs = {r["geoid"]: r for r in load_interim("abs_asgs")["sa2"]}
    census_p = load_interim_payload("abs_census")
    census = census_p["data"]
    cities = json.loads((WEB_DATA / "cities.json").read_text())
    geo = Geo(world)
    grid, owner = geo.grid, geo.owner
    abbr = {s["fips"]: s["abbr"] for s in load_interim("abs_asgs")["states"]}
    samples = world["county_samples"]

    city_of_cell = {}
    for c in sorted(cities, key=lambda c: c["population"]):  # bigger cities win shared cells
        for cell in c["footprint"]:
            city_of_cell[cell] = c["id"]

    cols = ["geoid", "name", "state", "sa4", "sa4_name", "population", "land_km2", "density", *METRICS.keys(), *PCT_KEYS, "cbsa", "cell"]
    fields = [
        F("geoid", "SA2 code", "text", "", "ABS Statistical Area Level 2 code (ASGS 2021).", "SA2 代碼"),
        F("name", "Area", "text", "", "SA2 area name (a suburb, town or rural district).", "地區"),
        F("state", "State", "text", "", "State or territory.", "州／領地"),
        F("sa4", "SA4 code", "text", "", "The SA4 region the area belongs to.", "SA4 代碼"),
        F("sa4_name", "Region", "text", "", "SA4 region name.", "區域"),
        F("population", "Population", "int", "people", "Usual residents, 2021 Census G01.", "人口", "常住人口，2021 年人口普查 G01。"),
        F("land_km2", "Area", "km2", "km²", "Area of the region (ABS, Albers).", "面積", "區域面積（ABS，Albers 投影）。", source="abs_asgs"),
        F("density", "Density", "float", "people / km²", "Population ÷ area.", "人口密度", "人口 ÷ 面積。"),
    ]
    for key, (_fn, _lid, m) in METRICS.items():
        fields.append(F(key, m["name"], m["format"], m["unit"], m["description"], m["name_zh"], m["description_zh"], m["higher_is"]))
    for k, zh in zip(PCT_KEYS, ["森林", "農作物", "牧草地", "建成區"]):
        fields.append(F(k, k.capitalize() if k != "crop" else "Cropland", "pct", "share of land",
                        "Mean land-cover share of the region's hex samples.", zh, "區域內格子取樣的平均土地覆蓋比例。", source="land_cover"))
    fields.append(F("cbsa", "City", "text", "", "The city (Significant Urban Area) that covers most of the region's hexes, if any.", "城市"))
    fields.append(F("cell", "Hex", "int", "", "A representative land hex of the region.", "代表格"))

    pct = world.get("pct")
    cells_of: dict[int, list] = {}
    for i, smp in enumerate(samples):
        for x in smp:
            if x >= 0:
                cells_of.setdefault(x, []).append(i)
    rows = []
    for k, geoid in enumerate(world["counties"]):
        meta = asgs[geoid]
        rec = census["SA2"].get(geoid, {})
        p = rec.get("G01.Tot_P_P")
        area = meta.get("area_km2")
        cells = cells_of.get(k, [])
        cnt = Counter(cells)
        land = {}
        for key in PCT_KEYS:
            if pct and cells:
                land[key] = round(sum(pct[key][i] for i in cells) / len(cells) / 100, 4)
            else:
                land[key] = None
        cities_here = Counter(city_of_cell[i] for i in cells if i in city_of_cell)
        cbsa = cities_here.most_common(1)[0][0] if cities_here and cities_here.most_common(1)[0][1] * 2 >= len(cells) else None
        x, y = interior_point(geo.shape(meta["rings"]))
        rep = max(cnt, key=lambda i: (cnt[i], -math.hypot(grid.center(*grid.col_row(i))[0] - x, grid.center(*grid.col_row(i))[1] - y))) if cnt else -1
        if rep < 0:
            c0 = grid.cell_at(x, y)
            rep = c0 if c0 >= 0 and owner[c0] >= 0 else None
        vals = region_values(rec)
        rows.append([geoid, meta["name"], abbr.get(meta["state_fips"]), meta.get("sa4"), meta.get("sa4_name"), p, round(area, 1) if area else None,
                     round(p / area, 2) if p and area else None, *[vals[key] for key in METRICS], *[land[k] for k in PCT_KEYS],
                     cbsa, rep])
    write_web("counties.json", {"vintage": census_p.get("vintage") or "2021 Census", "unit_name": "SA2 area",
                                "unit_name_zh": "SA2 地區", "fields": fields, "columns": cols, "rows": rows})
    print(f"    {len(rows)} SA2 areas")
