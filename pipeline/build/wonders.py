"""Wonders: UNESCO World Heritage properties, leading universities and a few landmarks, each picked by a published rule.

* world_heritage: every UNESCO World Heritage property in Australia on the mainland or Tasmania (offshore territories left
  out), ranked by year of inscription. Natural and mixed properties are drawn as natural wonders (the reef and coast
  properties as coastal), cultural ones as monuments.
* university: the Group of Eight plus any other university in the QS top 150 or ARWU top 200 (as printed in Wikipedia's list).
* landmark: a short hand-picked list, marked curated.

Writes web/data/wonders.json (loaded eagerly; a few tens of kB).
"""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path

from ..core.store import load_interim, load_interim_payload, write_web
from .resources import Locator

REQUIRES = ["_world", "wonders_au", "cities.json"]
PRODUCES = ["wonders.json"]

KINDS = {"natural", "recreation", "coastal", "monument", "university", "landmark"}
WHS_KINDS = ["natural", "coastal", "monument"]
RINGS = 3  # offshore properties (reefs, bays) snap to land this many hexes away
QS_MAX, ARWU_MAX = 150, 200
GROUP_OF_EIGHT = {"University of Adelaide", "Australian National University", "University of Melbourne", "Monash University",
                  "University of New South Wales", "University of Queensland", "University of Sydney",
                  "University of Western Australia"}
COASTAL = ("Great Barrier Reef", "Ningaloo", "Shark Bay")
SHORT_UNI = {"University of New South Wales": "UNSW", "Australian National University": "ANU",
             "University of Technology Sydney": "UTS", "RMIT University": "RMIT", "Monash University": "Monash",
             "University of Western Australia": "UWA"}
LANDMARK_STATE = {"Parliament House, Canberra": "ACT", "Australian War Memorial": "ACT"}  # hex owned by NSW
STATE_OF = {  # properties whose point falls in another state's hex (border or offshore)
    "Willandra Lakes Region": "NSW",
}


def _short(name: str) -> str:
    name = re.sub(r"\s*\(.*?\)", "", name).split(",")[0]
    name = re.sub(r" National Park$", "", name)
    return name.replace("University of ", "Univ. of ") if len(name) > 28 else name


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def _rules(whs_n: int) -> list[dict]:
    return [
        {"id": "world_heritage", "kind": "natural", "kinds": WHS_KINDS, "year": 2025,
         "text": f"The {whs_n} UNESCO World Heritage properties in Australia on the mainland or Tasmania (Lord Howe Island, "
                 "Macquarie Island and the Heard and McDonald Islands are off the map), from Wikipedia's list of "
                 "Australian World Heritage Sites. Ranked by year of inscription, oldest first. Natural and mixed properties "
                 "are drawn as natural wonders (the reef and coast properties as coastal wonders), cultural properties as "
                 "monuments. A property that spans several sites (the Convict Sites, the Fossil Mammal Sites, the "
                 "Gondwana Rainforests) is shown once, at one representative point."},
        {"id": "university", "kind": "university", "year": 2025,
         "text": "The Group of Eight research universities (Adelaide, ANU, Melbourne, Monash, UNSW, Queensland, Sydney, "
                 f"Western Australia) plus any other Australian university ranked in the QS top {QS_MAX} or the ARWU top "
                 f"{ARWU_MAX} (a banded rank counts by the top of its band), using the rankings printed in Wikipedia's list of "
                 "universities in Australia. Ranked by best QS position, then ARWU. Only the main campus is shown. "
                 "No research-spending data is open, so rankings stand in for research standing."},
        {"id": "landmark", "kind": "landmark", "curated": True,
         "text": "Hand-picked by this project, not ranked by any data: widely recognised Australian sites that are not already "
                 "World Heritage wonders (the Sydney Opera House and Uluru are World Heritage properties). Listed alphabetically; "
                 "positions from the Wikipedia articles' coordinates."},
    ]


def world_heritage(loc: Locator, rows: list[dict]):
    out = []
    for w in sorted(rows, key=lambda w: (w["year"] or 9999, w["name"])):
        filed = STATE_OF.get(w["name"]) or (w["states"][0] if len(w["states"]) == 1 else None)
        at = loc.place(w["lon"], w["lat"], rings=RINGS, filed=filed)
        if at is None:
            continue
        coastal = any(k in w["name"] for k in COASTAL)
        kind = "coastal" if coastal else "monument" if w["type"] == "cultural" else "natural"
        name = w["name"].split(", Western Australia")[0]
        out.append({"id": f"whs-{w['unesco_id']}" if w.get("unesco_id") else f"whs-{_slug(name)}", "name": name,
                    "name_zh": w.get("name_zh"), "short": _short(name), "kind": kind, "rule": "world_heritage",
                    "metrics": {"inscribed": w["year"], "type": w["type"], "unesco_id": w.get("unesco_id")},
                    **at, "x": at["x"], "y": at["y"], "cells": None, "curated": False})
    for k, x in enumerate(out, 1):
        x["rank"] = k
    return out


def universities(loc: Locator, rows: list[dict], year: int):
    picked = []
    for u in rows:
        g8 = u["title"].removeprefix("The ") in GROUP_OF_EIGHT
        if u["title"] == "Adelaide University":
            continue  # the 2026 merger of Adelaide and UniSA; the University of Adelaide stands for it
        if g8 or (u["qs"] is not None and u["qs"] <= QS_MAX) or (u["arwu"] is not None and u["arwu"] <= ARWU_MAX):
            picked.append((g8, u))
    picked.sort(key=lambda t: (t[1]["qs"] if t[1]["qs"] is not None else 9999, t[1]["arwu"] or 9999))
    out = []
    for g8, u in picked:
        at = loc.place(u["lon"], u["lat"], rings=2, filed=u["state"])
        if at is None:
            continue
        title = u["title"].removeprefix("The ")
        out.append({"id": f"univ-{_slug(title)}", "name": title, "name_zh": u.get("name_zh"),
                    "short": SHORT_UNI.get(title) or _short(title), "kind": "university", "rule": "university",
                    "metrics": {"qs": u["qs"], "arwu": u["arwu"], "times": u["times"], "group_of_eight": g8, "year": year},
                    **at, "cells": None, "curated": False})
    for k, x in enumerate(out, 1):
        x["rank"] = k
    return out


def landmarks(loc: Locator, rows: list[dict], taken: set):
    out = []
    for r in sorted(rows, key=lambda r: r["name"]):
        at = loc.place(r["lon"], r["lat"], rings=2, filed=LANDMARK_STATE.get(r["name"]))
        if at is None:
            continue
        wid = f"lm-{_slug(r['name'])}"
        if wid in taken:
            continue
        out.append({"id": wid, "name": r["name"], "name_zh": r.get("name_zh"), "short": _short(r["name"]),
                    "kind": "landmark", "rule": "landmark", "metrics": {"note": r.get("note")},
                    **at, "cells": None, "curated": True, "listed_as": r["title"]})
    for k, x in enumerate(out, 1):
        x["rank"] = k
    return out


def build() -> None:
    world = load_interim("_world")
    loc = Locator(world)
    payload = load_interim_payload("wonders_au")
    data = payload["data"]
    whs = world_heritage(loc, data["world_heritage"])
    unis = universities(loc, data["universities"], 2025)
    lms = landmarks(loc, data["landmarks"], {x["id"] for x in whs})
    wonders = whs + unis + lms
    doc = {
        "version": 1,
        "vintage": {"world_heritage": f"UNESCO list as on {payload['vintage']}", "universities": "Wikipedia ranking table (THE, ARWU, QS) as retrieved",
                    "landmarks": payload["vintage"]},
        "sources": ["wonders_au"],
        "rules": _rules(len(whs)),
        "national": {"world_heritage_sites": len(whs), "universities": len(unis)},
        "wonders": wonders,
    }
    write_web("wonders.json", doc)
    print(f"    {len(wonders)} wonders: {dict(Counter(x['rule'] for x in wonders))}")


# --- check --------------------------------------------------------------------------------


def _is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def check(web_dir) -> list[tuple[str, str]]:
    web = Path(web_dir)
    path = web / "wonders.json"
    if not path.exists():
        return [("NOTE", "wonders.json not built (optional)")]
    d = json.loads(path.read_text())

    def load(name):
        p = web / name
        return json.loads(p.read_text()) if p.exists() else None

    world = load("world.json") or {}
    cities = load("cities.json") or []
    g = world.get("grid") or {}
    n_cells = (g.get("cols") or 0) * (g.get("rows") or 0)
    owner = world.get("owner") or []
    counties = {c["geoid"] for c in world.get("counties") or []}
    city_ids = {c["id"] for c in cities}

    def cell_ok(c):
        return isinstance(c, int) and not isinstance(c, bool) and (not n_cells or 0 <= c < n_cells) and \
            (not owner or (c < len(owner) and owner[c] >= 0))

    bad = []
    if d.get("version") != 1:
        bad.append("version must be 1")
    if not isinstance(d.get("sources"), list) or not d.get("sources"):
        bad.append("sources must be a non-empty list")
    rules = {r.get("id"): r for r in d.get("rules") or []}
    if not rules or not all(isinstance(r.get("text"), str) and r.get("kind") in KINDS
                            and set(r.get("kinds") or [r.get("kind")]) <= KINDS for r in rules.values()):
        bad.append("rules must each have an id, a kind (and optional kinds) and text")
    ids, ranks = set(), Counter()
    for x in d.get("wonders") or []:
        tag = f"wonder {x.get('id')!r}"
        if not isinstance(x.get("id"), str) or x["id"] in ids:
            bad.append(f"{tag}: missing or duplicate id")
        ids.add(x.get("id"))
        r = rules.get(x.get("rule"))
        if r is None or x.get("kind") not in (r.get("kinds") or [r.get("kind")]):
            bad.append(f"{tag}: unknown rule or kind not allowed by its rule")
        if not isinstance(x.get("rank"), int) or x["rank"] < 1:
            bad.append(f"{tag}: rank must be an int >= 1")
        ranks[(x.get("rule"), x.get("rank"))] += 1
        if not isinstance(x.get("name"), str) or not isinstance(x.get("short"), str):
            bad.append(f"{tag}: name/short missing")
        if x.get("name_zh") is not None and not isinstance(x["name_zh"], str):
            bad.append(f"{tag}: name_zh must be a string or null")
        if not isinstance(x.get("metrics"), dict):
            bad.append(f"{tag}: metrics must be an object")
        if not cell_ok(x.get("cell")) or not _is_num(x.get("x")) or not _is_num(x.get("y")):
            bad.append(f"{tag}: bad cell/x/y")
        if x.get("cells") is not None and (not x["cells"] or not all(cell_ok(c) for c in x["cells"])):
            bad.append(f"{tag}: cells must be null or a non-empty list of land cells")
        if x.get("state") is not None and not (isinstance(x["state"], str) and re.fullmatch(r"[A-Z]{2,3}", x["state"])):
            bad.append(f"{tag}: state {x.get('state')!r}")
        if x.get("county") is not None and counties and x["county"] not in counties:
            bad.append(f"{tag}: county not in world.json")
        if x.get("cbsa") is not None and city_ids and x["cbsa"] not in city_ids:
            bad.append(f"{tag}: cbsa not in cities.json")
        if not isinstance(x.get("curated"), bool) or x.get("curated") != bool(rules.get(x.get("rule"), {}).get("curated")):
            bad.append(f"{tag}: curated must match its rule")
    dup = [k for k, v in ranks.items() if v > 1]
    if dup:
        bad.append(f"duplicate ranks within a rule: {dup[:3]}")
    out = [("FAIL", f"wonders.json: {m}") for m in bad[:12]]
    if len(bad) > 12:
        out.append(("FAIL", f"wonders.json: ... and {len(bad) - 12} more problems"))
    size = path.stat().st_size
    out.append(("WARN" if size > 300_000 else "PASS", f"wonders.json {size / 1e3:.0f} kB (eager budget ~300 kB)"))
    n = len(d.get("wonders") or [])
    by_rule = Counter(x.get("rule") for x in d.get("wonders") or [])
    if not bad:
        out.append(("PASS", f"wonders.json: {n} wonders ({', '.join(f'{v} {k}' for k, v in by_rule.items())})"))
    if not 15 <= n <= 60:
        out.append(("WARN", f"wonders.json: {n} wonders (expected about 15-60)"))
    return out
