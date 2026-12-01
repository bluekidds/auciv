"""Tile resources: Australia's power stations and mines placed on the hex map.

Like strategic resources on a Civ tile, but only meaningful sites; each type has a threshold stated in its description.
Power plants come from Geoscience Australia's Major Power Stations (operational rows only, grouped per station); wind and
solar farms are summed per hex first. Mines come from GA's Australian Operating Mines (operating status only; the dataset
holds no production figures, so a mine is a count of 1 and mines of one commodity in one hex are combined).

Each item carries its `state` (abbr) and the `cbsa` (here a cities.json id: the city whose footprint holds the hex, or
null). `summary` totals the mapped sites per type, nationally and per state. `types` is listed in rank order (the
frontend uses that order when only one icon fits a cell).
"""

from __future__ import annotations

import json
import re
from collections import defaultdict
from pathlib import Path

from ..core.geo import MapProjection
from ..core.hexgrid import HexGrid
from ..core.paths import WEB_DATA
from ..core.store import load_interim, write_web

REQUIRES = ["_world", "ga_power", "ga_mines", "cities.json"]
PRODUCES = ["resources.json"]

STE_ABBR = {"1": "NSW", "2": "VIC", "3": "QLD", "4": "SA", "5": "WA", "6": "TAS", "7": "NT", "8": "ACT"}
STATES = list(STE_ABBR.values())

# --- thresholds (MW, from GA's nameplate capacity) ------------------------------
PLANT_MIN = {"hydro": 100, "coal": 500, "gas": 500, "pumped_storage": 100}  # single stations, by fuel
CLUSTER_MIN = {"wind": 150, "solar": 100}  # summed per hex
OPERATING = "Operating"

POWER_SRC, MINES_SRC = "ga_power", "ga_mines"
ONE_ICON = "A station that holds several fuels is placed once, by the fuel with most capacity."
CLUSTER = "Farms are summed per hex (a wind or solar farm is often filed as several stations)."
MINE_RULE = ("Operating mines only (status 'Operating'; mines under development or on care and maintenance are left out). "
             "GA publishes no production figures, so each mine counts as 1 and mines of this commodity in one hex are combined.")


def _t(id, name, name_zh, category, emoji, color, unit, description, description_zh, source, icon=None):
    return {"id": id, "name": name, "name_zh": name_zh, "category": category, "emoji": emoji,
            "icon": icon or f"r-{id}", "color": color, "unit": unit, "description": description,
            "description_zh": description_zh, "source": source}


TYPES = [
    _t("hydro", "Hydroelectric dam", "水力發電廠", "energy", "💧", "#3fa7d6", "MW",
       f"Conventional hydro stations of at least {PLANT_MIN['hydro']} MW (GA Major Power Stations, nameplate capacity). "
       "Operational stations only.",
       f"裝置容量至少 {PLANT_MIN['hydro']} 百萬瓦的常規水力發電廠（澳洲地球科學局主要發電廠資料）。僅計運轉中的電廠。", POWER_SRC),
    _t("pumped_storage", "Pumped-storage hydro", "抽水蓄能電廠", "energy", "🔄", "#2f7fb8", "MW",
       f"Pumped-storage stations of at least {PLANT_MIN['pumped_storage']} MW (Tumut 3, Wivenhoe, ...): grid batteries made of "
       "two reservoirs. Operational stations only.",
       f"裝置容量至少 {PLANT_MIN['pumped_storage']} 百萬瓦的抽水蓄能電廠（兩座水庫組成的電網「電池」）。僅計運轉中的電廠。", POWER_SRC),
    _t("uranium", "Uranium mine", "鈾礦", "mineral", "⚛️", "#6fcf3f", "mines",
       f"Every operating uranium mine (Ranger, Olympic Dam, Four Mile, ...), as it is a scarce strategic mineral. {MINE_RULE}",
       "所有運轉中的鈾礦（戰略稀有礦產）。每座礦場計為 1，同一六角格內同類礦場合併。僅計運轉中的礦場。", MINES_SRC),
    _t("lithium", "Lithium mine", "鋰礦", "mineral", "🧪", "#c7e3f0", "mines",
       f"Every operating lithium mine (Greenbushes, Pilgangoora, Mt Marion, ...). {MINE_RULE}",
       "所有運轉中的鋰礦（綠崖、皮爾甘古拉等）。每座礦場計為 1，同一六角格內同類礦場合併。僅計運轉中的礦場。", MINES_SRC),
    _t("gold", "Gold mine", "金礦", "mineral", "🥇", "#d4af37", "mines",
       f"Gold and silver mines (GA commodity group 'Precious metals'). {MINE_RULE}",
       "金銀礦（地球科學局礦產類別「貴金屬」）。每座礦場計為 1，同一六角格內同類礦場合併。僅計運轉中的礦場。", MINES_SRC),
    _t("copper", "Copper mine", "銅礦", "mineral", "🥉", "#b87333", "mines",
       f"Copper-bearing base-metal mines (copper, with gold or uranium by-products). {MINE_RULE}",
       "含銅的基本金屬礦（銅，並伴生金或鈾）。每座礦場計為 1，同一六角格內同類礦場合併。僅計運轉中的礦場。", MINES_SRC),
    _t("iron", "Iron-ore mine", "鐵礦", "mineral", "⛓️", "#8a4b2a", "mines",
       f"Iron-ore mines, mostly in the Pilbara of Western Australia. {MINE_RULE}",
       "鐵礦場，多數位於西澳皮爾巴拉地區。每座礦場計為 1，同一六角格內同類礦場合併。僅計運轉中的礦場。", MINES_SRC),
    _t("bauxite", "Bauxite mine", "鋁土礦", "mineral", "🧱", "#c0653a", "mines",
       f"Bauxite (aluminium ore) mines: Weipa, Gove, Boddington, Huntly, Willowdale. {MINE_RULE}",
       "鋁土礦（鋁的原料礦）：韋帕、戈夫、博丁頓等。每座礦場計為 1，同一六角格內同類礦場合併。僅計運轉中的礦場。", MINES_SRC),
    _t("coal_mine", "Coal mine", "煤礦", "mineral", "⛏️", "#4a4038", "mines",
       f"Coal mines (thermal and metallurgical) in New South Wales, Queensland and elsewhere. {MINE_RULE}",
       "煤礦（動力煤與煉焦煤），主要在新南威爾斯與昆士蘭。每座礦場計為 1，同一六角格內同類礦場合併。僅計運轉中的礦場。", MINES_SRC),
    _t("other_mineral", "Other mine", "其他礦場", "mineral", "💎", "#8f7fb0", "mines",
       f"Everything else GA lists: nickel, cobalt and other battery metals, zinc-lead, mineral sands, rare earths, tin, "
       f"tungsten, graphite, diamonds, phosphate and potash. {MINE_RULE}",
       "地球科學局列出的其他礦產：鎳、鈷等電池金屬、鋅鉛、重礦砂、稀土、錫、鎢、石墨、鑽石、磷與鉀肥。"
       "每座礦場計為 1，同一六角格內同類礦場合併。僅計運轉中的礦場。", MINES_SRC, icon="r-other_mineral"),
    _t("coal_plant", "Coal power station", "燃煤電廠", "energy", "🏭", "#5a5a5a", "MW",
       f"Stations with at least {PLANT_MIN['coal']} MW of coal capacity (GA, nameplate). Value is the whole station. "
       f"{ONE_ICON} Operational stations only (stations GA marks decommissioned or non-operational are left out; Liddell, closing in 2023, may still be listed as operating in this edition).",
       f"燃煤裝置容量至少 {PLANT_MIN['coal']} 百萬瓦的電廠（地球科學局，銘牌容量）。數值為整座電廠。僅計運轉中的電廠。", POWER_SRC),
    _t("gas_plant", "Gas power station", "燃氣電廠", "energy", "⚡", "#f08a24", "MW",
       f"Stations with at least {PLANT_MIN['gas']} MW of natural-gas capacity (GA, nameplate). Value is the whole station. "
       f"{ONE_ICON} Operational stations only.",
       f"天然氣裝置容量至少 {PLANT_MIN['gas']} 百萬瓦的電廠（地球科學局，銘牌容量）。數值為整座電廠。僅計運轉中的電廠。", POWER_SRC),
    _t("wind", "Wind farms", "風力發電場", "energy", "🌬️", "#9fd8cb", "MW",
       f"Wind capacity, shown where a hex totals at least {CLUSTER_MIN['wind']} MW (GA, nameplate). {CLUSTER} "
       "Operational farms only.",
       f"風力發電裝置容量，同一六角格合計至少 {CLUSTER_MIN['wind']} 百萬瓦才標示（銘牌容量）。僅計運轉中的風場。", POWER_SRC),
    _t("solar", "Solar farms", "太陽能發電場", "energy", "☀️", "#ffc93c", "MW",
       f"Utility-scale solar capacity, shown where a hex totals at least {CLUSTER_MIN['solar']} MW (GA, nameplate; rooftop "
       f"solar is not included). {CLUSTER} Operational farms only.",
       f"公用事業規模太陽能裝置容量，同一六角格合計至少 {CLUSTER_MIN['solar']} 百萬瓦才標示（不含屋頂太陽能）。僅計運轉中的電場。", POWER_SRC),
]
RANK = {t["id"]: i for i, t in enumerate(TYPES)}
NOT_ADDITIVE: set[str] = set()
SUMMARY_NOTE = ("Totals of the mapped sites only: each type has a threshold (see its description), so these are not a "
                "state's or the nation's full capacity or mine count. Mines count 1 each (GA publishes no output).")

COMMODITY_TYPE = [  # (substring of GA's commodity group, type id), first match wins
    ("Iron ore", "iron"), ("Coal", "coal_mine"), ("Precious metals", "gold"), ("Bauxite", "bauxite"),
    ("Lithium", "lithium"), ("Uranium", "uranium"), ("Base metals - Cu", "copper"),
]


def mine_type(commodity: str) -> str:
    for key, tid in COMMODITY_TYPE:
        if key in commodity:
            return tid
    return "other_mineral"


def _fmt(n: float) -> str:
    return f"{n:,.0f}"


class Locator:
    """lon/lat → {x, y, cell, state, cbsa}. Points just offshore snap to a nearby land hex (up to `rings`)."""

    def __init__(self, world: dict):
        self.proj = MapProjection(**world["projection"])
        self.grid = HexGrid(**world["grid"])
        self.owner = world["owner"]
        self.county, self.geoids = world["county"], world["counties"]
        self.abbrs = [STE_ABBR.get(code) for code in world["states"]]
        path = WEB_DATA / "cities.json"
        city_of: dict[int, str] = {}
        if path.exists():
            for c in json.loads(path.read_text()):
                for cell in c.get("footprint") or []:
                    city_of.setdefault(cell, c["id"])
        self.city_of = city_of

    def land_cell(self, x, y, rings: int = 1) -> int:
        grid, owner = self.grid, self.owner
        cell = grid.cell_at(x, y)
        if cell < 0:
            return -1
        if owner[cell] >= 0:
            return cell
        seen, frontier = {cell}, [cell]
        for _ in range(rings):
            ring = list(dict.fromkeys(n for c in frontier for n in grid.neighbours(c) if n not in seen))
            seen.update(ring)
            land = [n for n in ring if owner[n] >= 0]
            if land:
                return min(land, key=lambda n: _dist2(grid.center(*grid.col_row(n)), (x, y)))
            frontier = ring
        return -1

    def place(self, lon, lat, rings: int = 1, filed: str | None = None) -> dict | None:
        """`filed`: the state abbr the source files the site under (used when it is a mapped state)."""
        if lon is None or lat is None:
            return None
        x, y = self.proj(lon, lat)
        cell = self.land_cell(x, y, rings)
        if cell < 0:
            return None
        return self.at_cell(x, y, cell, filed)

    def at_cell(self, x, y, cell, filed=None) -> dict:
        if self.grid.cell_at(round(x, 1), round(y, 1)) != cell:
            x, y = self.grid.center(*self.grid.col_row(cell))
        state = filed if filed in STATES else self.abbrs[self.owner[cell]]
        ci = self.county[cell]
        return {"x": round(x, 1), "y": round(y, 1), "cell": cell, "state": state, "cbsa": self.city_of.get(cell),
                "county": self.geoids[ci] if ci >= 0 else None}


def _dist2(a, b) -> float:
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2


def _item(type_id, name, at, value, detail):
    at = {k: v for k, v in at.items() if k != "county"}  # resources.json items carry state and cbsa only
    return {"type": type_id, "name": name, **at, "value": value, "detail": detail}


def power_plants(loc: Locator, stations: list[dict]) -> list[dict]:
    singles, clusters = [], defaultdict(list)
    for s in stations:
        fuel, mw = s["fuel"], s["mw"]
        if not mw:
            continue
        at = loc.place(s["lon"], s["lat"], filed=s["state"])
        if at is None:
            continue
        key = {"coal": "coal_plant", "gas": "gas_plant"}.get(fuel, fuel)
        if fuel in PLANT_MIN and mw >= PLANT_MIN[fuel]:
            singles.append((key, s, at))
        if fuel in CLUSTER_MIN:
            clusters[(fuel, at["cell"])].append((s, at))
    items = []
    for key, s, at in singles:
        also = [f"{k.replace('_', ' ')} {_fmt(v)} MW" for k, v in (s.get("fuels") or {}).items() if k != s["fuel"] and v >= 1]
        detail = ", ".join(x for x in (s.get("owner"), s["state"]) if x) + (f"; also {', '.join(also)}" if also else "")
        items.append(_item(key, s["name"], at, round(s["mw"]), detail))
    for (fuel, cell), group in clusters.items():
        mw = sum(s["mw"] for s, _ in group)
        if mw < CLUSTER_MIN[fuel]:
            continue
        group.sort(key=lambda g: -g[0]["mw"])
        lead, at = group[0]
        if len(group) == 1:
            name, detail = lead["name"], ", ".join(x for x in (lead.get("owner"), lead["state"]) if x)
        else:
            name = f"{lead['name']} (+{len(group) - 1})"
            owners = list(dict.fromkeys(s["owner"] for s, _ in group if s.get("owner")))
            detail = (f"{len(group)} stations incl. {lead['name']} ({_fmt(lead['mw'])} MW); "
                      + (", ".join(owners[:2]) + (f" and {len(owners) - 2} more" if len(owners) > 2 else "") + "; " if owners else "")
                      + str(lead["state"]))
        items.append(_item(fuel, name, at, round(mw), detail))
    return items


def mines(loc: Locator, rows: list[dict]) -> list[dict]:
    groups = defaultdict(list)
    for m in rows:
        if m["status"] != OPERATING:
            continue
        at = loc.place(m["lon"], m["lat"], filed=m["state"])
        if at is not None:
            groups[(mine_type(m["commodity"]), at["cell"])].append((m, at))
    items = []
    for (tid, cell), group in groups.items():
        group.sort(key=lambda g: g[0]["name"])
        lead, at = group[0]
        if len(group) == 1:
            detail = f"{lead['commodity']}, {lead['state']}"
        else:
            detail = f"{len(group)} mines: " + ", ".join(m["name"] for m, _ in group[:4]) + \
                     (f" and {len(group) - 4} more" if len(group) > 4 else "") + f"; {lead['state']}"
        name = lead["name"] if len(group) == 1 else f"{lead['name']} (+{len(group) - 1})"
        items.append(_item(tid, name, at, len(group), detail))
    return items


def summarize(items: list[dict], types: list[dict]) -> dict:
    """National and per-state {type: {count, value, unit}} over the mapped items."""
    def blank(t):
        return {"count": 0, "value": None if t["id"] in NOT_ADDITIVE else 0, "unit": t["unit"]}

    by_id = {t["id"]: t for t in types}
    national = {t["id"]: blank(t) for t in types}
    states: dict[str, dict] = {}
    for it in items:
        t = by_id[it["type"]]
        rows = [national[t["id"]]]
        if it["state"]:
            rows.append(states.setdefault(it["state"], {}).setdefault(t["id"], blank(t)))
        for row in rows:
            row["count"] += 1
            if row["value"] is not None and it["value"] is not None:
                row["value"] += it["value"]
    for row in [*national.values(), *(r for st in states.values() for r in st.values())]:
        if row["value"] is not None:
            row["value"] = round(row["value"])
    return {"note": SUMMARY_NOTE, "national": national, "states": dict(sorted(states.items()))}


def build() -> None:
    world = load_interim("_world")
    loc = Locator(world)
    power, mine_rows = load_interim("ga_power"), load_interim("ga_mines")
    items = power_plants(loc, power["items"]) + mines(loc, mine_rows["items"])
    items.sort(key=lambda it: (RANK[it["type"]], -(it["value"] or 0), it["name"]))
    present = {it["type"] for it in items}
    types = [t for t in TYPES if t["id"] in present]
    write_web("resources.json", {"types": types, "items": items, "summary": summarize(items, types)})
    counts = defaultdict(int)
    for it in items:
        counts[it["type"]] += 1
    print("    " + ", ".join(f"{t['id']} {counts[t['id']]}" for t in types))
    print(f"    {len(items)} items; {sum(1 for it in items if it['cbsa'])} inside a city footprint")


# ------------------------------------------------------------------ check


def check(web_dir) -> list[tuple[str, str]]:
    web = Path(web_dir)
    path = web / "resources.json"
    if not path.exists():
        return [("NOTE", "resources.json not built (optional; run: build resources --deps)")]
    doc = json.loads(path.read_text())
    out, bad = [], []
    for k in ("types", "items", "summary"):
        if k not in doc:
            return [("FAIL", f"resources.json lacks '{k}'")]
    world = json.loads((web / "world.json").read_text()) if (web / "world.json").exists() else {}
    g = world.get("grid") or {}
    n = (g.get("cols") or 0) * (g.get("rows") or 0)
    owner = world.get("owner") or []
    cpath = web / "cities.json"
    city_ids = {c["id"] for c in json.loads(cpath.read_text())} if cpath.exists() else None
    tids = [t.get("id") for t in doc["types"]]
    if len(tids) != len(set(tids)):
        bad.append("duplicate type ids")
    for t in doc["types"]:
        for k in ("id", "name", "category", "emoji", "icon", "color", "unit", "description", "source"):
            if not isinstance(t.get(k), str) or not t[k]:
                bad.append(f"type {t.get('id')!r}: '{k}' missing")
        if t.get("category") not in ("energy", "mineral", "agri"):
            bad.append(f"type {t.get('id')!r}: bad category")
        for k in ("name_zh", "description_zh"):
            if k in t and not isinstance(t[k], str):
                bad.append(f"type {t.get('id')!r}: '{k}' must be a string")
    missing_zh = [t.get("id") for t in doc["types"] if not t.get("name_zh") or not t.get("description_zh")]
    count = defaultdict(int)
    for i, it in enumerate(doc["items"]):
        tag = f"item {i} ({it.get('name')!r})"
        if it.get("type") not in tids:
            bad.append(f"{tag}: unknown type")
            continue
        count[it["type"]] += 1
        c = it.get("cell")
        if not isinstance(c, int) or (n and not 0 <= c < n) or (owner and 0 <= (c if isinstance(c, int) else -1) < len(owner) and owner[c] < 0):
            bad.append(f"{tag}: cell {c!r} is not land")
        if not all(isinstance(it.get(k), (int, float)) for k in ("x", "y")):
            bad.append(f"{tag}: x/y")
        if it.get("value") is not None and not isinstance(it["value"], (int, float)):
            bad.append(f"{tag}: value must be a number or null")
        if it.get("state") is not None and not (isinstance(it["state"], str) and re.fullmatch(r"[A-Z]{2,3}", it["state"])):
            bad.append(f"{tag}: state {it.get('state')!r}")
        if it.get("cbsa") is not None and city_ids is not None and it["cbsa"] not in city_ids:
            bad.append(f"{tag}: cbsa not in cities.json")
    nat = doc["summary"].get("national", {})
    if set(nat) != set(tids):
        bad.append("summary.national must list every type")
    for tid in tids:
        if nat.get(tid, {}).get("count") != count[tid]:
            bad.append(f"summary.national.{tid} count differs from items")
    out += [("FAIL", f"resources.json: {m}") for m in bad[:12]]
    if len(bad) > 12:
        out.append(("FAIL", f"resources.json: ... and {len(bad) - 12} more problems"))
    if not bad:
        out.append(("PASS", f"resources.json: {len(doc['items'])} items, {len(tids)} types, "
                            f"{sum(1 for it in doc['items'] if it.get('cbsa'))} in a city footprint"))
        if missing_zh:
            out.append(("NOTE", f"resources.json: types without name_zh/description_zh: {missing_zh}"))
        out.append(("NOTE", "resources.json items by type: " + ", ".join(f"{t} {count[t]}" for t in tids)))
    size = path.stat().st_size
    if size > 300_000:
        out.append(("WARN", f"resources.json is {size / 1e3:.0f} kB"))
    return out
