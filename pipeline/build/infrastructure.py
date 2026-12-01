"""Tile improvements: major highways and railways rasterised onto hex links, plus ports and airports.

Lines are never shipped as polylines. Each Natural Earth 1:10m line is sampled every SAMPLE_KM along its length, each sample
is mapped to its hex, repeats in a row are dropped, a cell whose neighbours on the line already touch is dropped (the line
only clipped its corner), and every step between two cells becomes a link between neighbouring cells (a step that skips
cells is filled with a hex line walk). The browser draws a link as a road or rail segment from hex centre to hex centre.

Natural Earth's Australian road layer has no route names, so every link has a null name. Filtering keeps the map readable:
class 0 "National highway" = Natural Earth "Major Highway" at scale rank <= 4; class 1 "Major highway" = other major
highways, beltways and bypasses at rank <= 7 plus secondary highways at rank <= 6. Rail: scale rank <= 8; tier 0 = rank <= 6.
Links into Indonesia, Papua New Guinea or Timor-Leste (foreign land) are dropped.

Ports: Natural Earth's commercial ports plus a few big bulk-export ports it lacks, ranked by approximate throughput order
(no tonnage is published in a keyless open dataset). Airports: Natural Earth's airports plus the next busiest BITRE airports,
with passengers from BITRE. A site's `cell` is the land cell at its point, or the nearest one up to SITE_RINGS hexes away.
"""

from __future__ import annotations

import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

from ..core.geo import MapProjection, Shape, ShapeIndex
from ..core.hexgrid import HexGrid
from ..core.store import load_interim, load_interim_payload, write_web
from .resources import Locator

REQUIRES = ["_world", "natural_earth_roads", "natural_earth", "natural_earth_ports", "bitre_airports", "cities.json"]
PRODUCES = ["infrastructure.json"]

SAMPLE_KM = 4.0
NATIONAL_MAX_SCALERANK = 4
MAJOR_MAX_SCALERANK = 7
SECONDARY_MAX_SCALERANK = 6
MAJOR_TYPES = {"Major Highway", "Beltway", "Bypass"}
RAIL_MAX_SCALERANK = 8
RAIL_MAIN_SCALERANK = 6
SITE_RINGS = 2
ROAD_CLASSES = [{"id": "national", "name": "National highway"}, {"id": "major", "name": "Major highway"}]
RAIL_TIERS = [{"id": "main", "name": "Main line"}, {"id": "secondary", "name": "Secondary line"}]
HUBS = {"L": "Large hub", "M": "Medium hub", "S": "Small hub", "N": "Regional airport"}
HUB_MIN = {"L": 10_000_000, "M": 3_000_000, "S": 1_000_000, "N": 0}  # total passengers a year
MAX_AIRPORTS = 45

RULES = {
    "roads": "Natural Earth 1:10m roads in Australia, sampled every 4 km and snapped to hex-centre links. Class 0: major "
             f"highways at Natural Earth scale rank {NATIONAL_MAX_SCALERANK} or less (the national backbone). Class 1: other "
             f"major highways, beltways and bypasses at rank {MAJOR_MAX_SCALERANK} or less plus secondary highways at rank "
             f"{SECONDARY_MAX_SCALERANK} or less, where no class-0 road already joins the same two hexes. The layer has no route names.",
    "rail": f"Natural Earth 1:10m railroads at scale rank {RAIL_MAX_SCALERANK} or less, sampled every 4 km and snapped to hex-centre "
            f"links; tier 0 (main line) is scale rank {RAIL_MAIN_SCALERANK} or less. Natural Earth's rail line work is map art "
            "and carries no owner or traffic data; lines in other countries are clipped.",
    "ports": "Natural Earth's commercial ports on the Australian mainland and Tasmania, plus the big bulk-export ports it lacks "
             "(Dampier, Port Walcott, Hay Point, Abbot Point). Ranked by approximate order of annual cargo throughput "
             "(Port Hedland first); no tonnage is published in the open data used, so `tons` is null. Ports outside the "
             "hand-ranked list follow in Natural Earth scale-rank order.",
    "airports": "Natural Earth's airports plus the other airports among BITRE's busiest, placed by airport reference point "
                "(positions of the airports Natural Earth lacks are entered by hand). `enplanements` are BITRE outbound "
                "passengers for the year ended June; hub class by total passengers a year: large 10 million or more, medium 3 "
                "million or more, small 1 million or more, otherwise regional.",
}

# Natural Earth port name -> rank in the hand-ordered list (approximate cargo throughput, largest first).
PORT_ORDER = ["Port Hedland", "Dampier", "Newcastle", "Hay Point", "Gladstone", "Port Walcott", "Brisbane", "Port Kembla",
              "Melbourne", "Fremantle", "Botany Bay", "Abbot Point", "Weipa", "Geelong", "Townsville", "Darwin", "Port Lincoln",
              "Sydney", "Adelaide", "Whyalla", "Bunbury", "Hobart", "Burnie", "Devonport", "Portland", "Port Pirie", "Cairns",
              "Perth", "Mackay", "Esperance", "Albany", "Geraldton", "Port Augusta"]
EXTRA_PORTS = [  # big bulk ports Natural Earth lacks: (name, lon, lat)
    ("Dampier", 116.7125, -20.6567), ("Port Walcott", 117.1850, -20.5950), ("Hay Point", 149.3000, -21.2700),
    ("Abbot Point", 148.0830, -19.8800),
]
PORT_NAME = {"Botany Bay": "Botany Bay (Sydney)", "Sydney": "Sydney Harbour", "Hay Point": "Hay Point / Dalrymple Bay",
             "Port Walcott": "Port Walcott (Cape Lambert)"}

# BITRE airport name for the airports in the tables below: IATA -> (BITRE name, city)
IATA_BITRE = {
    "SYD": ("SYDNEY", "Sydney"), "MEL": ("MELBOURNE", "Melbourne"), "BNE": ("BRISBANE", "Brisbane"), "PER": ("PERTH", "Perth"),
    "ADL": ("ADELAIDE", "Adelaide"), "OOL": ("GOLD COAST", "Gold Coast"), "CNS": ("CAIRNS", "Cairns"),
    "CBR": ("CANBERRA", "Canberra"), "HBA": ("HOBART", "Hobart"), "DRW": ("DARWIN", "Darwin"),
    "TSV": ("TOWNSVILLE", "Townsville"), "ASP": ("ALICE SPRINGS", "Alice Springs"), "BHQ": ("BROKEN HILL", "Broken Hill"),
    "DBO": ("DUBBO", "Dubbo"), "ROK": ("ROCKHAMPTON", "Rockhampton"), "BME": ("BROOME", "Broome"),
    "PHE": ("PORT HEDLAND", "Port Hedland"),
}
EXTRA_AIRPORTS = {  # airports Natural Earth lacks: IATA -> (BITRE name, city, lon, lat), airport reference points
    "LST": ("LAUNCESTON", "Launceston", 147.214, -41.545), "MKY": ("MACKAY", "Mackay", 149.180, -21.172),
    "NTL": ("NEWCASTLE", "Newcastle", 151.834, -32.795), "MCY": ("SUNSHINE COAST", "Sunshine Coast", 153.091, -26.603),
    "BNK": ("BALLINA", "Ballina", 153.512, -28.834), "PPP": ("PROSERPINE", "Proserpine", 148.552, -20.495),
    "KTA": ("KARRATHA", "Karratha", 116.773, -20.712), "ZNE": ("NEWMAN", "Newman", 119.803, -23.418),
    "HTI": ("HAMILTON ISLAND", "Hamilton Island", 148.952, -20.358), "HVB": ("HERVEY BAY", "Hervey Bay", 152.880, -25.319),
    "BDB": ("BUNDABERG", "Bundaberg", 152.319, -24.904), "KGI": ("KALGOORLIE", "Kalgoorlie", 121.462, -30.789),
    "GET": ("GERALDTON", "Geraldton", 114.707, -28.796), "ABX": ("ALBURY", "Albury", 146.958, -36.068),
    "MQL": ("MILDURA", "Mildura", 142.086, -34.229), "WGA": ("WAGGA WAGGA", "Wagga Wagga", 147.466, -35.165),
    "AYQ": ("AYERS ROCK", "Uluru", 130.976, -25.186), "GLT": ("GLADSTONE", "Gladstone", 151.223, -23.870),
    "PQQ": ("PORT MACQUARIE", "Port Macquarie", 152.863, -31.436), "CFS": ("COFFS HARBOUR", "Coffs Harbour", 153.116, -30.321),
    "ISA": ("MOUNT ISA", "Mount Isa", 139.489, -20.664), "DPO": ("DEVONPORT", "Devonport", 146.430, -41.170),
    "BWT": ("BURNIE", "Burnie", 145.731, -40.999), "EMD": ("EMERALD", "Emerald", 148.179, -23.569),
    "ARM": ("ARMIDALE", "Armidale", 151.617, -30.528), "TMW": ("TAMWORTH", "Tamworth", 150.847, -31.084),
    "ALH": ("ALBANY", "Albany", 117.809, -34.943),
}
AIRPORT_STATE = {"OOL": "QLD", "ABX": "NSW", "MQL": "VIC"}  # airports whose hex another state owns
NE_AIRPORT_FIX = {"Kingsford Smith": "Sydney Kingsford Smith"}


# ------------------------------------------------------------------ hex helpers


def _axial(grid: HexGrid, cell: int) -> tuple[int, int]:
    col, row = grid.col_row(cell)
    return col - (row - (row & 1)) // 2, row


def _from_axial(grid: HexGrid, q: int, r: int) -> int:
    col = q + (r - (r & 1)) // 2
    if 0 <= col < grid.cols and 0 <= r < grid.rows:
        return grid.index(col, r)
    return -1


def hex_distance(grid: HexGrid, a: int, b: int) -> int:
    (q1, r1), (q2, r2) = _axial(grid, a), _axial(grid, b)
    return (abs(q1 - q2) + abs(r1 - r2) + abs((q1 + r1) - (q2 + r2))) // 2


def hex_walk(grid: HexGrid, a: int, b: int) -> list[int]:
    """Cells on the hex line from a to b, both included (cube lerp with a tiny nudge to break ties)."""
    n = hex_distance(grid, a, b)
    if n <= 1:
        return [a, b] if a != b else [a]
    (q1, r1), (q2, r2) = _axial(grid, a), _axial(grid, b)
    out = []
    for i in range(n + 1):
        t = i / n
        x = q1 + (q2 - q1) * t + 1e-6
        z = r1 + (r2 - r1) * t + 1e-6
        y = -x - z
        rx, ry, rz = round(x), round(y), round(z)
        dx, dy, dz = abs(rx - x), abs(ry - y), abs(rz - z)
        if dx > dy and dx > dz:
            rx = -ry - rz
        elif dy <= dz:
            rz = -rx - ry
        c = _from_axial(grid, rx, rz)
        if c >= 0 and (not out or out[-1] != c):
            out.append(c)
    return out


def sample_cells(grid: HexGrid, pts: list[tuple[float, float]], keep=None) -> list[list[int]]:
    """Runs of distinct consecutive cells along a projected line, sampled every SAMPLE_KM. `keep(x, y)` False
    breaks the run (the sample is dropped)."""
    runs, run = [], []

    def add(x, y):
        nonlocal run
        if keep is not None and not keep(x, y):
            if len(run) > 1:
                runs.append(run)
            run = []
            return
        c = grid.cell_at(x, y)
        if c < 0:
            return
        if not run or run[-1] != c:
            run.append(c)

    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        steps = max(1, math.ceil(math.hypot(x1 - x0, y1 - y0) / SAMPLE_KM))
        for i in range(steps):
            t = i / steps
            add(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
    if pts:
        add(*pts[-1])
    if len(run) > 1:
        runs.append(run)
    return runs


def straighten(grid: HexGrid, run: list[int]) -> list[int]:
    """Drop detour cells: where the cells before and after a cell are neighbours themselves, the line only clipped
    that cell's corner. Without this, a road running along a row boundary zigzags between two rows."""
    out = []
    for c in run:
        while len(out) >= 2 and c in grid.neighbours(out[-2]):
            out.pop()
        if not out or out[-1] != c:
            out.append(c)
    return out


def links_of(grid: HexGrid, run: list[int]) -> list[tuple[int, int]]:
    out = []
    run = straighten(grid, [c for path in ([run[0]], *(hex_walk(grid, a, b)[1:] for a, b in zip(run, run[1:])))
                            for c in path])
    for a, b in zip(run, run[1:]):
        path = hex_walk(grid, a, b)
        for u, v in zip(path, path[1:]):
            if u != v:
                out.append((u, v) if u < v else (v, u))
    return out


# ------------------------------------------------------------------ roads and rail


def road_class(f) -> int | None:
    sr = f["scalerank"] if f["scalerank"] is not None else 99
    if f["type"] == "Major Highway" and sr <= NATIONAL_MAX_SCALERANK:
        return 0
    if (f["type"] in MAJOR_TYPES and sr <= MAJOR_MAX_SCALERANK) or (f["type"] == "Secondary Highway" and sr <= SECONDARY_MAX_SCALERANK):
        return 1
    return None


def build_roads(grid, proj, owner, ne):
    cls_of = {}
    for f in ne["roads"]:
        cls = road_class(f)
        if cls is None:
            continue
        for line in f["lines"]:
            pts = [proj(lon, lat) for lon, lat in line]
            for run in sample_cells(grid, pts):
                for a, b in links_of(grid, run):
                    if owner[a] < 0 and owner[b] < 0:
                        continue
                    if owner[a] == -2 or owner[b] == -2:
                        continue  # into another country
                    cls_of[(a, b)] = min(cls, cls_of.get((a, b), 9))
    return [[a, b, cls, None] for (a, b), cls in sorted(cls_of.items())]


def build_rail(grid, proj, owner, ne, foreign_idx):
    tier_of = {}

    def keep(x, y):
        return foreign_idx.locate(x, y) < 0

    for f in ne["rail"]:
        sr = f["scalerank"] if f["scalerank"] is not None else 99
        if sr > RAIL_MAX_SCALERANK:
            continue
        tier = 0 if sr <= RAIL_MAIN_SCALERANK else 1
        for line in f["lines"]:
            pts = [proj(lon, lat) for lon, lat in line]
            for run in sample_cells(grid, pts, keep):
                for a, b in links_of(grid, run):
                    if owner[a] == -2 or owner[b] == -2 or (owner[a] < 0 and owner[b] < 0):
                        continue
                    tier_of[(a, b)] = min(tier, tier_of.get((a, b), 9))
    return [[a, b, t] for (a, b), t in sorted(tier_of.items())]


# ------------------------------------------------------------------ sites


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def build_ports(loc: Locator, ports: list[dict]) -> list[dict]:
    pts = {}
    for p in ports:
        if p["name"] in PORT_ORDER and p["name"] not in pts:
            pts[p["name"]] = (p["lon"], p["lat"], p["scalerank"])
    for name, lon, lat in EXTRA_PORTS:
        pts.setdefault(name, (lon, lat, 6))
    for p in ports:  # the rest of Natural Earth's list, only where it lands on the Australian map
        pts.setdefault(p["name"], (p["lon"], p["lat"], p["scalerank"]))
    seen, out = set(), []
    for name, (lon, lat, sr) in pts.items():
        at = loc.place(lon, lat, rings=SITE_RINGS)
        if at is None or (at["cell"], name) in seen:
            continue
        seen.add((at["cell"], name))
        order = PORT_ORDER.index(name) if name in PORT_ORDER else 100 + sr
        out.append((order, name, at, lon, lat))
    out.sort(key=lambda t: (t[0], t[1]))
    ports_out = []
    for rank, (_, name, at, lon, lat) in enumerate(out, 1):
        x, y = loc.proj(lon, lat)
        ports_out.append({"id": _slug(name), "name": PORT_NAME.get(name, name), "type": "coastal", "rank": rank, "tons": None,
                          "domestic": None, "foreign": None, "imports": None, "exports": None, "year": None,
                          **{**at, "x": round(x, 1), "y": round(y, 1)}})
    return ports_out


def hub_of(total: int | None) -> str | None:
    if total is None:
        return None
    return next(k for k in ("L", "M", "S", "N") if total >= HUB_MIN[k])


def build_airports(loc: Locator, ne_airports: list[dict], pax: dict, year) -> list[dict]:
    cands = {}
    for a in ne_airports:
        iata = a.get("iata")
        if iata in IATA_BITRE:
            cands[iata] = (a["name"], IATA_BITRE[iata][1], a["lon"], a["lat"], IATA_BITRE[iata][0])
    for iata, (bname, city, lon, lat) in EXTRA_AIRPORTS.items():
        cands.setdefault(iata, (city, city, lon, lat, bname))
    rows = []
    for iata, (name, city, lon, lat, bname) in cands.items():
        yrs = pax.get(bname) or {}
        cur, prev = yrs.get(str(year)), yrs.get(str(year - 1))
        if not cur:
            continue
        at = loc.place(lon, lat, rings=SITE_RINGS, filed=AIRPORT_STATE.get(iata))
        if at is None:
            continue
        x, y = loc.proj(lon, lat)
        rows.append({"id": iata, "name": NE_AIRPORT_FIX.get(name, name), "city": city, "hub": hub_of(cur["total"]),
                     "enplanements": _out(pax, bname, year), "enplanements_prev": _out(pax, bname, year - 1),
                     "cargo_lbs": None, "passengers": cur["total"], "year": year,
                     **{**at, "x": round(x, 1), "y": round(y, 1)}})
    rows.sort(key=lambda a: -(a["passengers"] or 0))
    return rows[:MAX_AIRPORTS]


def _out(pax, bname, year):
    rec = (pax.get(bname) or {}).get(str(year))
    return rec["out"] if rec and rec.get("out") is not None else None


# ------------------------------------------------------------------ build


def build() -> None:
    world = load_interim("_world")
    grid, proj, owner = HexGrid(**world["grid"]), MapProjection(**world["projection"]), world["owner"]
    ne = load_interim("natural_earth_roads")
    foreign = load_interim("natural_earth")["countries"]
    foreign_idx = ShapeIndex([Shape([[proj(lon, lat) for lon, lat in r] for r in c["rings"]]) for c in foreign], cell_km=100)
    roads = build_roads(grid, proj, owner, ne)
    rail = build_rail(grid, proj, owner, ne, foreign_idx)

    loc = Locator(world)
    ports = build_ports(loc, load_interim("natural_earth_ports")["ports"])
    bitre = load_interim_payload("bitre_airports")
    year = bitre["data"]["latest_year"]
    airports = build_airports(loc, load_interim("natural_earth_ports")["airports"], bitre["data"]["airports"], year)

    ne_vintage = load_interim_payload("natural_earth_roads")["vintage"]
    doc = {
        "version": 1,
        "vintage": {"roads": ne_vintage, "rail": ne_vintage, "ports": f"{load_interim_payload('natural_earth_ports')['vintage']}; order by approximate throughput",
                    "airports": f"{bitre['vintage']}"},
        "sources": ["natural_earth_roads", "natural_earth_ports", "bitre_airports"],
        "rules": RULES,
        "road_classes": ROAD_CLASSES,
        "rail_tiers": RAIL_TIERS,
        "hubs": HUBS,
        "roads": roads,
        "rail": rail,
        "ports": ports,
        "airports": airports,
    }
    write_web("infrastructure.json", doc)
    road_cells = {c for a, b, *_ in roads for c in (a, b) if owner[c] >= 0}
    rail_cells = {c for a, b, _ in rail for c in (a, b) if owner[c] >= 0}
    land = sum(1 for o in owner if o >= 0)
    n0 = sum(1 for r in roads if r[2] == 0)
    print(f"    roads: {n0} national + {len(roads) - n0} major links on {len(road_cells)} of {land} land hexes; "
          f"rail: {len(rail)} links on {len(rail_cells)} hexes; {len(ports)} ports, {len(airports)} airports")


# ------------------------------------------------------------------ check


def check(web_dir: Path) -> list[tuple[str, str]]:
    path = Path(web_dir) / "infrastructure.json"
    if not path.exists():
        return [("NOTE", "infrastructure.json not built (optional; run: build infrastructure --deps)")]
    out = []
    doc = json.loads(path.read_text())
    for k in ("version", "vintage", "sources", "road_classes", "roads", "rail", "ports", "airports"):
        if k not in doc:
            out.append(("FAIL", f"infrastructure.json lacks '{k}'"))
    if any(lv == "FAIL" for lv, _ in out):
        return out
    if doc["version"] != 1:
        out.append(("FAIL", f"infrastructure.json version {doc['version']!r} (expected 1)"))
    wpath = Path(web_dir) / "world.json"
    world = json.loads(wpath.read_text()) if wpath.exists() else None
    if not world or "grid" not in world:
        return out + [("NOTE", "infrastructure.json: world.json unavailable, cell checks skipped")]
    g = world["grid"]
    grid = HexGrid(g["radius"], g["cols"], g["rows"])
    owner = world.get("owner") or []
    n = grid.size
    county_ids = {c["geoid"] for c in world.get("counties", [])}
    cpath = Path(web_dir) / "cities.json"
    city_ids = {c["id"] for c in json.loads(cpath.read_text())} if cpath.exists() else None
    spath = Path(web_dir) / "sources.json"
    if spath.exists():
        src = json.loads(spath.read_text())
        ids = {s["id"] for s in (src.get("sources", src) if isinstance(src, dict) else src) if isinstance(s, dict)}
        miss = [s for s in doc["sources"] if s not in ids]
        if ids and miss:
            out.append(("WARN", f"infrastructure.json cites sources missing from sources.json: {miss}"))

    def bad_link(link, ncls):
        if not isinstance(link, list) or len(link) < 3:
            return "shape"
        a, b, c = link[:3]
        if not all(isinstance(v, int) for v in (a, b, c)):
            return "types"
        if not (0 <= a < b < n):
            return "order/range"
        if b not in grid.neighbours(a):
            return "not neighbours"
        if len(owner) == n and owner[a] < 0 and owner[b] < 0:
            return "no land end"
        if len(owner) == n and (owner[a] == -2 or owner[b] == -2):
            return "foreign land"
        if not 0 <= c < ncls:
            return "class"
        return None

    for key, ncls in (("roads", len(doc["road_classes"])), ("rail", len(doc.get("rail_tiers") or [0, 1]))):
        links = doc[key]
        bad = [(l, why) for l in links if (why := bad_link(l, ncls))]
        pairs = [tuple(l[:2]) for l in links if isinstance(l, list)]
        dup = len(pairs) - len(set(pairs))
        if bad or dup:
            out.append(("FAIL", f"infrastructure.json {key}: {len(bad)} bad links (e.g. {bad[:2]}), {dup} duplicates"))
        else:
            cells = {c for l in links for c in l[:2]}
            out.append(("PASS", f"infrastructure.json {key}: {len(links)} neighbour links on {len(cells)} hexes"))
    if any(not (r[3] is None or isinstance(r[3], str)) for r in doc["roads"] if len(r) > 3):
        out.append(("FAIL", "infrastructure.json roads: route name must be a string or null"))

    def check_sites(key, num_keys):
        probs = []
        for s in doc[key]:
            c = s.get("cell")
            if not isinstance(c, int) or not 0 <= c < n or (len(owner) == n and owner[c] < 0):
                probs.append(f"{s.get('id')}: cell {c!r} is not land")
                continue
            if any(s.get(k) is not None and not isinstance(s.get(k), (int, float)) for k in num_keys):
                probs.append(f"{s.get('id')}: non-numeric value")
            cx, cy = grid.center(*grid.col_row(c))
            if not all(isinstance(s.get(k), (int, float)) for k in ("x", "y")) or \
                    math.dist((cx, cy), (s["x"], s["y"])) > (SITE_RINGS + 1) * g["radius"] * 2:
                probs.append(f"{s.get('id')}: x/y far from its cell")
            if s.get("state") is not None and not (isinstance(s["state"], str) and re.fullmatch(r"[A-Z]{2,3}", s["state"])):
                probs.append(f"{s.get('id')}: state {s.get('state')!r}")
            if s.get("cbsa") is not None and city_ids is not None and s["cbsa"] not in city_ids:
                probs.append(f"{s.get('id')}: unknown cbsa {s['cbsa']}")
            if s.get("county") is not None and county_ids and s["county"] not in county_ids:
                probs.append(f"{s.get('id')}: unknown county {s['county']}")
        ids = [s.get("id") for s in doc[key]]
        if len(ids) != len(set(ids)):
            probs.append("duplicate ids")
        return probs

    for key, nums in (("ports", ("tons", "domestic", "foreign", "imports", "exports", "rank")),
                      ("airports", ("enplanements", "enplanements_prev", "cargo_lbs", "passengers"))):
        probs = check_sites(key, nums)
        if probs:
            out.append(("FAIL", f"infrastructure.json {key}: {len(probs)} problems, e.g. {probs[:3]}"))
        else:
            metro = sum(1 for s in doc[key] if s.get("cbsa"))
            out.append(("PASS", f"infrastructure.json {key}: {len(doc[key])} sites, {metro} in a mapped city"))
    hubs = Counter(a.get("hub") for a in doc["airports"])
    out.append(("NOTE", "infrastructure.json airports by hub: " + ", ".join(f"{k or 'none'} {v}" for k, v in
                                                                         sorted(hubs.items(), key=lambda kv: str(kv[0])))))
    size = path.stat().st_size
    if size > 300_000:
        out.append(("WARN", f"infrastructure.json is {size / 1e3:.0f} kB (eager files should stay under ~300 kB)"))
    return out
