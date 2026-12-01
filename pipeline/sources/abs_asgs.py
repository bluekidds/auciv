"""ABS Australian Statistical Geography Standard (ASGS) Edition 3 (2021) boundaries.

States and territories (STE), Statistical Areas Level 2 and 4 (SA2, the map's "regions", grouped into SA4) and Significant Urban Areas
(SUA, the map's cities), fetched as generalised GeoJSON from the ABS ArcGIS REST services.
"""

from __future__ import annotations

from ..core.geo import geojson_rings, load_geojson
from ..core.source import Source, SourceInfo

BASE = "https://geo.abs.gov.au/arcgis/rest/services/ASGS2021/{layer}/MapServer/1/query"
QUERY = "?where=1%3D1&outFields=*&outSR=4326&f=geojson&maxAllowableOffset=0.01&geometryPrecision=4&returnGeometry=true"
LAYERS = ["STE", "SA4", "SUA"]
SA2_QUERY = ("?where=1%3D1&outFields=sa2_code_2021,sa2_name_2021,sa3_code_2021,sa4_code_2021,sa4_name_2021,"
             "state_code_2021,area_albers_sqkm&outSR=4326&f=geojson&maxAllowableOffset=0.01&geometryPrecision=4"
             "&returnGeometry=true&orderByFields=sa2_code_2021")
SA2_PAGES = [0, 2000]

# STE code → postal-style abbreviation and Traditional Chinese name.
STATES = {
    "1": ("NSW", "新南威爾斯州"),
    "2": ("VIC", "維多利亞州"),
    "3": ("QLD", "昆士蘭州"),
    "4": ("SA", "南澳大利亞州"),
    "5": ("WA", "西澳大利亞州"),
    "6": ("TAS", "塔斯馬尼亞州"),
    "7": ("NT", "北領地"),
    "8": ("ACT", "澳大利亞首都領地"),
}
# Lord Howe Island (NSW, 159°E) and Macquarie Island (TAS, 54°S) sit far off the map; rings outside this box are
# dropped (lon_min, lat_min, lon_max, lat_max).
MAP_BBOX = (112.0, -44.5, 154.5, -9.0)


def in_bbox(ring) -> bool:
    x0, y0, x1, y1 = MAP_BBOX
    lon = sum(p[0] for p in ring) / len(ring)
    lat = sum(p[1] for p in ring) / len(ring)
    return x0 <= lon <= x1 and y0 <= lat <= y1


def _rings(feature) -> list:
    g = feature.get("geometry")
    if not g:
        return []
    return [r for r in geojson_rings(g) if len(r) >= 3 and in_bbox(r)]


class AbsAsgs(Source):
    info = SourceInfo(
        id="abs_asgs",
        title="ASGS Edition 3 (2021) digital boundaries: STE, SA4, SUA",
        publisher="Australian Bureau of Statistics",
        homepage="https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3",
        license="CC BY 4.0",
        description="Generalised outlines of the 8 states and territories, the 107 Statistical Areas Level 4 (the map's "
        "regions) and the Significant Urban Areas (the map's cities), from the ABS ArcGIS REST services "
        "(generalised layer, simplified to ~1 km).",
        used_for=["State and territory borders", "Regions (SA4)", "City footprints (SUA)"],
    )

    def fetch(self, force=False):
        for layer in LAYERS:
            self.download(BASE.format(layer=layer) + QUERY, f"{layer}_2021_gen.geojson", force=force)
        for k, off in enumerate(SA2_PAGES):  # 2,473 SA2s; the service returns at most 2,000 per request
            self.download(BASE.format(layer="SA2") + SA2_QUERY + f"&resultOffset={off}&resultRecordCount=2000",
                          f"SA2_2021_gen_{k}.geojson", force=force)

    def process(self):
        states = []
        for f in load_geojson(self.raw_dir / "STE_2021_gen.geojson"):
            p = f["properties"]
            code = p["state_code_2021"]
            if code not in STATES:
                continue  # Other Territories (9): Jervis Bay, Christmas, Cocos, Norfolk Islands
            abbr, zh = STATES[code]
            states.append({"fips": code, "abbr": abbr, "name": p["state_name_2021"], "name_zh": zh,
                           "area_km2": p.get("area_albers_sqkm"), "rings": _rings(f)})
        regions = []
        for f in load_geojson(self.raw_dir / "SA4_2021_gen.geojson"):
            p = f["properties"]
            rings = _rings(f)
            if p["state_code_2021"] not in STATES or not rings:
                continue  # migratory/offshore/no-usual-address pseudo regions have no geometry
            regions.append({"geoid": p["sa4_code_2021"], "name": p["sa4_name_2021"], "state_fips": p["state_code_2021"],
                            "gccsa": p.get("gccsa_code_2021"), "area_km2": p.get("area_albers_sqkm"), "rings": rings})
        urban = []
        for f in load_geojson(self.raw_dir / "SUA_2021_gen.geojson"):
            p = f["properties"]
            rings = _rings(f)
            name = p["sua_name_2021"]
            if not rings or name.startswith("Not in any") or name.startswith("Migratory") or name.startswith("No usual"):
                continue
            urban.append({"code": p["sua_code_2021"], "name": name, "area_km2": p.get("area_albers_sqkm"), "rings": rings})
        sa2 = []
        for k in range(len(SA2_PAGES)):
            for f in load_geojson(self.raw_dir / f"SA2_2021_gen_{k}.geojson"):
                p = f["properties"]
                rings = _rings(f)
                if p["state_code_2021"] not in STATES or not rings:
                    continue
                sa2.append({"geoid": p["sa2_code_2021"], "name": p["sa2_name_2021"], "state_fips": p["state_code_2021"],
                            "sa4": p["sa4_code_2021"], "sa4_name": p["sa4_name_2021"], "area_km2": p.get("area_albers_sqkm"),
                            "rings": rings})
        print(f"    {len(states)} states, {len(regions)} SA4, {len(sa2)} SA2, {len(urban)} SUA")
        return {
            "vintage": "ASGS Edition 3 (2021)",
            "_files": [f"{layer}_2021_gen.geojson" for layer in LAYERS] + [f"SA2_2021_gen_{k}.geojson" for k in range(len(SA2_PAGES))],
            "sa2": sa2,
            "states": states,
            "regions": regions,
            "urban": urban,
        }
