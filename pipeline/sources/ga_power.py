"""Geoscience Australia Major Power Stations (National Electricity Infrastructure, CC BY 4.0)."""

import json
import zipfile

from ..core.source import Source, SourceInfo

URL = "https://d28rz98at9flks.cloudfront.net/150022/150022_01_1.zip"
ZIP = "150022_01_1.zip"
MEMBER = "JSON/Major_Power_Stations.geojson"

STATE_ABBR = {
    "New South Wales": "NSW", "Victoria": "VIC", "Queensland": "QLD", "South Australia": "SA",
    "Western Australia": "WA", "Tasmania": "TAS", "Northern Territory": "NT", "Australian Capital Territory": "ACT",
}


def fuel_of(primary, generation_type) -> str:
    """Map GA's PRIMARYFUELTYPE / GENERATIONTYPE to one of: coal, gas, hydro, pumped_storage, wind, solar,
    biomass, biogas, diesel, other."""
    p = (primary or "").strip().lower()
    g = (generation_type or "").strip().lower()
    if p == "water":
        return "pumped_storage" if "pumped" in g else "hydro"
    if p == "coal":
        return "coal"
    if p in ("natural gas", "gas", "compressed natural gas", "coal seam methane"):
        return "gas"
    if p in ("wind", "solar", "biomass", "biogas"):
        return p
    if p in ("diesel", "distillate", "fuel oil"):
        return "diesel"
    return "other"


def group_stations(features) -> list[dict]:
    """Operational rows only, grouped by (NAME, STATE): MW summed, fuel = the fuel holding most MW."""
    groups: dict[tuple, dict] = {}
    for f in features:
        p = f.get("properties") or {}
        if p.get("OPERATIONALSTATUS") != "Operational" or not p.get("NAME"):
            continue
        geom = f.get("geometry") or {}
        if geom.get("type") != "Point":
            continue
        lon, lat = geom["coordinates"][:2]
        state = STATE_ABBR.get(p.get("STATE") or "")
        mw = p.get("GENERATIONMW")
        mw = float(mw) if isinstance(mw, (int, float)) else 0.0
        fuel = fuel_of(p.get("PRIMARYFUELTYPE"), p.get("GENERATIONTYPE"))
        g = groups.setdefault((p["NAME"].strip(), state), {"fuels": {}, "pts": [], "owner": None})
        g["fuels"][fuel] = g["fuels"].get(fuel, 0.0) + mw
        g["pts"].append((mw, lon, lat))
        g["owner"] = g["owner"] or (p.get("OWNER") or None)
    out = []
    for (name, state), g in groups.items():
        fuel = max(g["fuels"], key=lambda k: g["fuels"][k])
        total = sum(g["fuels"].values())
        w = sum(m for m, _, _ in g["pts"]) or 0.0
        if w > 0:
            lon = sum(m * x for m, x, _ in g["pts"]) / w
            lat = sum(m * y for m, _, y in g["pts"]) / w
        else:
            lon = sum(x for _, x, _ in g["pts"]) / len(g["pts"])
            lat = sum(y for _, _, y in g["pts"]) / len(g["pts"])
        item = {"name": name, "fuel": fuel, "mw": round(total, 1) if total > 0 else None, "state": state,
                "lon": round(lon, 5), "lat": round(lat, 5)}
        if g["owner"]:
            item["owner"] = g["owner"]
        if len(g["fuels"]) > 1:
            item["fuels"] = {k: round(v, 1) for k, v in sorted(g["fuels"].items(), key=lambda kv: -kv[1])}
        out.append(item)
    out.sort(key=lambda s: (-(s["mw"] or 0), s["name"]))
    return out


class GaPower(Source):
    info = SourceInfo(
        id="ga_power",
        title="Major Power Stations (National Electricity Infrastructure)",
        publisher="Geoscience Australia",
        homepage="https://ecat.ga.gov.au/geonetwork/srv/eng/catalog.search#/metadata/150022",
        license="CC BY 4.0",
        description="Operational power stations of Australia with fuel, capacity (MW), owner and position. Rows for one "
        "station (units, fuels) are grouped by name and state. The dataset holds no battery storage.",
        used_for=["Power plants on the resource layer"],
    )

    def fetch(self, force=False):
        self.download(URL, ZIP, force=force, expect_binary=True)

    def process(self):
        with zipfile.ZipFile(self.raw_dir / ZIP) as z:
            feats = json.loads(z.read(MEMBER))["features"]
        items = group_stations(feats)
        return {"vintage": "GA Major Power Stations (National Electricity Infrastructure)", "_files": [ZIP],
                "items": items}
