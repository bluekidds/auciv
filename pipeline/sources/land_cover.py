"""Modelled land cover for Australia from rainfall, latitude and urban outlines.

Australia has no keyless, stdlib-readable land-cover raster (DEA Land Cover and NVIS need GIS libraries), so the map
uses a transparent biome model instead: CHIRPS long-term annual rainfall (0.1°) decides the broad vegetation zone,
latitude splits the tropical north from the temperate south, and ABS Significant Urban Area outlines mark built-up
land. The result is a lon/lat raster of NLCD-equivalent class codes (the world builder's land-cover vocabulary).
It is a model of typical vegetation, not a survey of land use; the Almanac says so.
"""

from __future__ import annotations

import csv
from collections import defaultdict

from ..core.geo import Shape, ShapeIndex, geojson_rings, load_geojson
from ..core.source import Source, SourceInfo

STRIDE = 2  # 0.05° × 2 = 0.1°
LAT, LON = (-45, -9), (112, 155)
YEARS = list(range(2001, 2024))  # mean of 23 years smooths droughts and floods
URL = ("https://coastwatch.pfeg.noaa.gov/erddap/griddap/chirps20GlobalAnnualP05.csv"
       "?precip%5B(2001-01-01T00:00:00Z):1:(2023-01-01T00:00:00Z)%5D"
       f"%5B({LAT[0]}):{STRIDE}:({LAT[1]})%5D%5B({LON[0]}):{STRIDE}:({LON[1]})%5D")
FILE = f"chirps_annual_2001_2023_stride{STRIDE}.csv"
SUA_FILE = "../abs_asgs/SUA_2021_gen.geojson"

# NLCD-equivalent codes used by the world builder (see build/world.py COVER).
WET_FOREST, WOODLAND, SHRUB, GRASS, PASTURE, CROP, BARREN, DEVELOPED = 42, 41, 52, 71, 81, 82, 31, 23
TROPIC_LAT = -23.4


def classify(rain_mm: float, lat: float) -> int:
    """Biome class from mean annual rainfall (mm) and latitude (°, negative south)."""
    tropical = lat > TROPIC_LAT - 2.5  # the monsoon north reaches a little past the Tropic of Capricorn
    if rain_mm >= 1300:
        return WET_FOREST                        # rainforest, wet sclerophyll and tall eucalypt forest
    if rain_mm >= 750:
        return GRASS if tropical and rain_mm < 1000 else WOODLAND   # tropical savanna grass vs eucalypt woodland
    if rain_mm >= 500:
        return GRASS if tropical else PASTURE    # Mitchell grass downs vs grazing country
    if rain_mm >= 330:
        return GRASS if tropical else CROP       # spinifex/grass vs the wheat-sheep belt
    if rain_mm >= 200:
        return SHRUB                             # mulga, saltbush, mallee
    return BARREN                                # sandy and stony deserts


class LandCover(Source):
    info = SourceInfo(
        id="land_cover",
        title="Modelled land cover (CHIRPS rainfall biome model)",
        publisher="Climate Hazards Center, UC Santa Barbara (CHIRPS v2.0, via NOAA ERDDAP); ABS (urban outlines)",
        homepage="https://www.chc.ucsb.edu/data/chirps",
        license="CHIRPS: public domain (CC0); ABS: CC BY 4.0",
        description="Mean annual rainfall 2001–2023 at 0.1° decides each point's broad biome (desert, shrubland, "
        "grassland/savanna, wheat-sheep cropping, grazing, eucalypt woodland, wet forest); Significant Urban Area outlines "
        "mark built-up land. A model of typical vegetation, not a land-use survey.",
        used_for=["Land cover and terrain art", "Land lenses (forest, farmland, scrub, built-up)"],
    )

    def fetch(self, force=False):
        self.download(URL, FILE, force=force)

    def process(self):
        sums: dict[tuple, list] = defaultdict(lambda: [0.0, 0])
        with open(self.raw_dir / FILE, newline="") as f:
            rows = csv.reader(f)
            next(rows), next(rows)
            for _t, la, lo, p in rows:
                if p == "NaN":
                    continue
                k = (round(float(la), 3), round(float(lo), 3))
                sums[k][0] += float(p)
                sums[k][1] += 1
        lats = sorted({k[0] for k in sums})
        lons = sorted({k[1] for k in sums})
        dlat = round((lats[-1] - lats[0]) / (len(lats) - 1), 4)
        dlon = round((lons[-1] - lons[0]) / (len(lons) - 1), 4)
        lat0, lon0 = lats[0], lons[0]
        nrows = round((lats[-1] - lat0) / dlat) + 1
        ncols = round((lons[-1] - lon0) / dlon) + 1
        grid = {(round((la - lat0) / dlat), round((lo - lon0) / dlon)): v for (la, lo), v in sums.items()}

        sua = []
        for feat in load_geojson(self.raw_dir / SUA_FILE):
            name = feat["properties"]["sua_name_2021"]
            if feat.get("geometry") and not name.startswith(("Not in", "Migratory", "No usual")):
                sua.append(Shape(geojson_rings(feat["geometry"])))
        sua_idx = ShapeIndex(sua, cell_km=1.0)  # lon/lat degrees here

        legend = {".": 0, "F": WET_FOREST, "W": WOODLAND, "S": SHRUB, "G": GRASS, "P": PASTURE, "C": CROP,
                  "B": BARREN, "U": DEVELOPED}
        code_char = {v: k for k, v in legend.items()}
        out_rows, counts = [], defaultdict(int)
        for r in range(nrows):
            lat = lat0 + r * dlat
            chars = []
            for c in range(ncols):
                lon = lon0 + c * dlon
                v = grid.get((r, c))
                if not v:
                    chars.append(".")
                    continue
                if sua_idx.locate(lon, lat) >= 0:
                    code = DEVELOPED
                else:
                    code = classify(v[0] / v[1], lat)
                chars.append(code_char[code])
                counts[code] += 1
            out_rows.append("".join(chars))
        print(f"    {ncols}×{nrows} raster at {dlon}°; classes {dict(counts)}")
        return {
            "vintage": "CHIRPS v2.0 mean annual rainfall 2001–2023; ASGS 2021 SUA",
            "_files": [FILE],
            "lon0": lon0, "dlon": dlon, "lat0": lat0, "dlat": dlat, "cols": ncols,
            "rows": out_rows, "legend": legend,
        }
