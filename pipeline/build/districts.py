"""Districts: each city's industry specialisation as strategy-game districts, from 2021 Census industry of employment.

The census (abs_census, table G54) counts employed residents by ANZSIC division where they LIVE, for every Significant
Urban Area and for Australia. There are no establishment counts, wages or year-on-year changes, so `avg_pay` and
`oty_pct` are null and `suppressed` is always 0 (Census counts are complete, never withheld). Industry codes in this
file ("naics" keys, kept for the frontend) are the division keys of pipeline/build/yields.py INDUSTRY_COLS.

Location quotient (LQ) = (city workers in the district's industries / city workers in all industries) / (the same
ratio for Australia).

The rule (published in the file as `rule`):
* A district's score is the LQ of the sum of its industries.
* It appears when that LQ is at least MIN_LQ and it has at least MIN_JOBS workers or MIN_SHARE of the city's workers
  ("broad"), or when one of its listed specialities (`sub`) has an LQ of at least SPECIALTY_LQ with at least
  SPECIALTY_JOBS workers or SPECIALTY_SHARE of the city's workers, and never under MIN_JOBS ("specialty").
* Districts are ranked by strength = workers above the national norm (emp - emp / LQ); up to MAX_PER_CITY are kept.
  A Harbor also needs a footprint hex on or next to water, or on a mapped river.
* The city-type badge comes from the strongest district, unless another is extreme (LQ >= BADGE_LQ and >= BADGE_SHARE
  of the city's workers). Its label is the speciality's nickname when one qualifies, else the district's. There is
  no university data, so Campus is measured by the education, professional-services and information sectors.
"""

from __future__ import annotations

import json
from pathlib import Path

from ..core.hexgrid import HexGrid
from ..core.paths import WEB_DATA
from ..core.store import load_interim, load_interim_payload, write_web
from .yields import INDUSTRY_COLS

REQUIRES = ["abs_census", "_world", "cities.json", "world.json"]
PRODUCES = ["districts.json"]

MIN_LQ = 1.25
MIN_JOBS = 500
MIN_SHARE = 0.03
SPECIALTY_LQ = 2.0
SPECIALTY_JOBS = 2000
SPECIALTY_SHARE = 0.01
MAX_PER_CITY = 5
TOP_INDUSTRIES = 8
ALL_OWN = [1, 2, 3, 5]
BADGE_LQ = 6.0
BADGE_SHARE = 0.03
TOTAL_COL = "G54.P_Tot_Tot"

STATE_CAPITALS = {"Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide", "Hobart", "Darwin"}

RULE_TEXT = (
    f"A district appears when the workers in its industries have a location quotient (the city's share of workers in "
    f"them divided by the Australian share) of at least {MIN_LQ:g} and number at least {MIN_JOBS:,} or {MIN_SHARE:.0%} "
    f"of the city's workers, or when one of its listed specialities has a location quotient of at least "
    f"{SPECIALTY_LQ:g} with at least {SPECIALTY_JOBS:,} workers or {SPECIALTY_SHARE:.0%} of the city's workers (and "
    f"never fewer than {MIN_JOBS:,}). Districts are ranked by how many workers they have above the national norm "
    f"(workers minus workers divided by the quotient); up to {MAX_PER_CITY} per city. A Harbor also needs a city hex "
    f"on or next to water or a mapped river. Workers are employed residents counted where they live (2021 Census, "
    f"industry of employment, ANZSIC divisions), not jobs at employers, so commuters count in their home city. The "
    f"city type is named after the strongest district, or after a district with a quotient of at least {BADGE_LQ:g} "
    f"and at least {BADGE_SHARE:.0%} of the city's workers when there is one, and labelled by its speciality when one "
    f"passes; 'Seat of government' and 'Capital city' go only to state and national capitals. There is no university "
    f"data, so Campus is measured by the education, professional services and information sectors."
)
RULE_TEXT_ZH = (
    f"當某區的產業就業人數的區位商數（該市在這些產業的就業比例除以全澳比例）不低於 {MIN_LQ:g}，且就業人數達 "
    f"{MIN_JOBS:,} 人或占全市就業人口 {MIN_SHARE:.0%} 時，該區出現；或其列出的專長之一區位商數不低於 "
    f"{SPECIALTY_LQ:g}，且就業人數達 {SPECIALTY_JOBS:,} 人或占全市 {SPECIALTY_SHARE:.0%}（且不得少於 {MIN_JOBS:,} 人）時亦會出現。"
    f"各區按高於全國水準的就業人數（就業人數減去就業人數除以區位商數）排序，每市最多 {MAX_PER_CITY} 個。港口區另需"
    f"城市有一格位於水邊或已繪製的河流上。就業人數指按居住地計的就業居民（2021 年人口普查，澳新行業分類 ANZSIC 大類），"
    f"並非雇主處的職位，因此通勤者計入其居住的城市。城市類型以最強的區命名；若有區的區位商數不低於 {BADGE_LQ:g} 且占全市"
    f"就業人口 {BADGE_SHARE:.0%} 以上，則以該區命名，有專長通過時則以專長稱呼；「政府所在地」與「首都」僅授予州府與國家首都。"
    f"由於沒有大學資料，校園區以教育、專業服務及資訊媒體產業衡量。"
)


def _d(id, name, name_zh, color, naics, sub, badge, labels, description, description_zh, caveat=None, caveat_zh=None):
    """`sub` and `labels` map industry keys to {en, zh}; the file stores them flat with `sub_zh` / `labels_zh`."""
    return {
        "id": id, "name": name, "name_zh": name_zh, "icon": "d-" + id.replace("_", "-"), "color": color,
        "naics": naics, "own": ALL_OWN,
        "sub": {k: v[0] for k, v in sub.items()}, "sub_zh": {k: v[1] for k, v in sub.items()},
        "badge": {"id": badge[0], "label": badge[1], "label_zh": badge[2],
                  "labels": {k: v[0] for k, v in labels.items()}, "labels_zh": {k: v[1] for k, v in labels.items()}},
        "description": description, "description_zh": description_zh, "caveat": caveat, "caveat_zh": caveat_zh,
    }


CATALOG = [
    _d("campus", "Campus", "校園", "#4a7bd0", ["education", "professional", "information"],
       {"education": ("Education & training", "教育及訓練"), "professional": ("Professional & technical services", "專業及技術服務"),
        "information": ("Media & telecommunications", "資訊媒體及電信")},
       ("scientific", "Knowledge city", "知識城市"),
       {"education": ("College town", "大學城"), "professional": ("Research city", "研究城市"),
        "information": ("Media & tech city", "媒體科技城")},
       "Knowledge work: schools, universities and training, professional, scientific and technical services, and "
       "information media and telecommunications.",
       "知識工作：學校、大學與培訓，專業、科學及技術服務，以及資訊媒體及電信。",
       "Measured by sector: the Census has no university enrolment, so a big campus shows through its education workers.",
       "按產業衡量：人口普查沒有大學入學資料，大型校園以其教育從業人員反映。"),
    _d("commercial_hub", "Commercial hub", "商業中心", "#d0a23a", ["finance", "real_estate"],
       {"finance": ("Banks, insurers & funds", "銀行、保險及基金"), "real_estate": ("Real estate & rental", "不動產及租賃")},
       ("commercial", "Finance city", "金融城市"),
       {"finance": ("Finance capital", "金融之都"), "real_estate": ("Property city", "地產城市")},
       "Finance, insurance, real estate and rental services.", "金融、保險、不動產及租賃服務。"),
    _d("industrial_zone", "Industrial zone", "工業區", "#c2643a", ["manufacturing", "mining"],
       {"manufacturing": ("Manufacturing", "製造業"), "mining": ("Mining", "礦業")},
       ("industrial", "Factory town", "工廠市鎮"),
       {"manufacturing": ("Factory town", "工廠市鎮"), "mining": ("Mining town", "礦業市鎮")},
       "Manufacturing plus mining (oil, gas, coal and metal ores).", "製造業加礦業（石油、天然氣、煤與金屬礦）。"),
    _d("harbor", "Harbor", "港口", "#2f8fb0", ["transportation"],
       {"transportation": ("Transport, postal & warehousing", "運輸、郵政及倉儲")},
       ("maritime", "Port city", "港口城市"), {"transportation": ("Port city", "港口城市")},
       "Transport, postal and warehousing: shipping, ports, rail and road freight, logistics.",
       "運輸、郵政及倉儲：航運、港口、鐵路與公路貨運、物流。",
       "Only for cities with a hex on or next to water or a mapped river.", "僅限有一格位於水邊或已繪製河流上的城市。"),
    _d("theater_square", "Theater square", "劇場廣場", "#a15bc4", ["arts"],
       {"arts": ("Arts & recreation services", "藝術及休閒服務")},
       ("cultural", "Arts city", "藝術城市"), {"arts": ("Arts city", "藝術城市")},
       "Culture and recreation: theatres, galleries, museums, sport and recreation services.",
       "文化與休閒：劇院、畫廊、博物館、體育及休閒服務。"),
    _d("entertainment_complex", "Entertainment complex", "娛樂綜合區", "#d0508a", ["accommodation"],
       {"accommodation": ("Hotels, cafes & restaurants", "酒店、咖啡店及餐廳")},
       ("entertainment", "Resort city", "度假城市"), {"accommodation": ("Resort city", "度假城市")},
       "Leisure and hospitality: hotels, resorts, restaurants, cafes, pubs and clubs.",
       "休閒及款待業：酒店、度假村、餐廳、咖啡店、酒吧及俱樂部。"),
    _d("government_plaza", "Government plaza", "政府廣場", "#8a9a5b", ["public_admin"],
       {"public_admin": ("Public administration & safety", "公共行政及安全")},
       ("governmental", "Government town", "政府市鎮"), {"public_admin": ("Government town", "政府市鎮")},
       "Public administration and safety: government departments, defence, police, courts, fire and emergency services.",
       "公共行政及安全：政府部門、國防、警察、法院、消防及緊急服務。",
       "Includes defence and local government: the census does not separate them.", "包含國防與地方政府：人口普查並未分開。"),
    _d("aqueduct", "Aqueduct & dam", "水道及水壩", "#3aa0a0", ["utilities"],
       {"utilities": ("Electricity, gas, water & waste", "電力、燃氣、水與廢棄物")},
       ("utility", "Utility town", "公用事業市鎮"), {"utilities": ("Utility town", "公用事業市鎮")},
       "Utilities: electricity, gas, water supply, sewerage and waste services.", "公用事業：電力、燃氣、供水、污水及廢棄物服務。"),
    _d("farmstead", "Farmstead", "農莊", "#7fbf3f", ["agriculture"],
       {"agriculture": ("Agriculture, forestry & fishing", "農林漁業")},
       ("agrarian", "Farming town", "農業市鎮"), {"agriculture": ("Farming town", "農業市鎮")},
       "Farming, forestry and fishing.", "農業、林業及漁業。"),
]
BY_ID = {d["id"]: d for d in CATALOG}
IDS = [d["id"] for d in CATALOG]


def _r(x, nd=3):
    return None if x is None else round(x, nd)


def lq(emp, total, us_emp, us_total):
    if emp is None or not total or not us_emp or not us_total:
        return None
    return (emp / total) / (us_emp / us_total)


def excess(emp, q) -> float:
    """Workers above the national norm: emp - emp / LQ (0 when LQ <= 1)."""
    return emp * (1 - 1 / q) if emp and q and q > 1 else 0.0


def jobs_of(rec: dict, keys: list[str]) -> int | None:
    """Workers in the given industries; None if the record lacks any of them."""
    total = 0
    for k in keys:
        v = rec.get(INDUSTRY_COLS[k][0])
        if v is None:
            return None
        total += v
    return int(total)


def evaluate(rec: dict, nat: dict, wet: bool = True) -> list[dict]:
    """Every district that passes the rule for one place, strongest first (max MAX_PER_CITY)."""
    total, us_total = rec.get(TOTAL_COL), nat.get(TOTAL_COL)
    out = []
    if not total or not us_total:
        return out
    for d in CATALOG:
        if d["id"] == "harbor" and not wet:
            continue
        emp = jobs_of(rec, d["naics"])
        if emp is None:
            continue
        dlq = lq(emp, total, jobs_of(nat, d["naics"]), us_total)
        share = emp / total
        broad = dlq is not None and dlq >= MIN_LQ and (emp >= MIN_JOBS or share >= MIN_SHARE)
        subs = []
        for code in d["sub"]:
            s = jobs_of(rec, [code])
            if s is None or s < MIN_JOBS:
                continue
            slq = lq(s, total, jobs_of(nat, [code]), us_total)
            if slq is not None and slq > 1:
                subs.append((code, slq, s, excess(s, slq)))
        special = [x for x in subs if x[1] >= SPECIALTY_LQ and (x[2] >= SPECIALTY_JOBS or x[2] >= SPECIALTY_SHARE * total)]
        best_sub = max(special or subs, key=lambda x: x[3], default=None)
        specialty = bool(special)
        if not (broad or specialty) or emp <= 0:
            continue
        strength = max(excess(emp, dlq) if broad else 0, best_sub[3] if specialty else 0)
        out.append({
            "id": d["id"], "lq": _r(dlq, 2), "emp": emp, "share": _r(share, 4), "avg_pay": None,
            "sub": best_sub[0] if best_sub else None, "sub_lq": _r(best_sub[1], 2) if best_sub else None,
            "sub_emp": best_sub[2] if best_sub else None, "sub_lower_bound": False if best_sub else None,
            "via": "broad" if broad else "specialty", "strength": round(strength),
            "suppressed": 0, "lower_bound": False,
        })
    out.sort(key=lambda r: -r["strength"])
    return out[:MAX_PER_CITY]


def badge_district(dists: list[dict]) -> dict | None:
    """The district the city type is named after: the strongest, unless a listed district is extreme."""
    if not dists:
        return None
    extreme = [d for d in dists if d["lq"] is not None and d["lq"] >= BADGE_LQ and (d["share"] or 0) >= BADGE_SHARE]
    return max(extreme, key=lambda d: d["strength"]) if extreme else dists[0]


def badge_for(best: dict | None, capital: bool = False, state_capital: bool = False) -> dict | None:
    if not best:
        return None
    d = BY_ID[best["id"]]
    sub = best["sub"]
    use_sub = sub is not None and best["sub_lq"] is not None and best["sub_lq"] >= SPECIALTY_LQ
    b = d["badge"]
    label = b["labels"].get(sub, b["label"]) if use_sub else b["label"]
    label_zh = b["labels_zh"].get(sub, b["label_zh"]) if use_sub else b["label_zh"]
    if d["id"] == "government_plaza" and capital:
        label, label_zh = "Capital city", "首都"
    elif d["id"] == "government_plaza" and state_capital:
        label, label_zh = "Seat of government", "政府所在地"
    if use_sub:
        text = f"{d['sub'][sub]}: {best['sub_lq']:.1f}x the national share of workers"
        text_zh = f"{d['sub_zh'][sub]}：全國比例的 {best['sub_lq']:.1f} 倍"
    else:
        text = f"{d['name']}: {best['lq']:.1f}x the national share of workers"
        text_zh = f"{d['name_zh']}：全國比例的 {best['lq']:.1f} 倍"
    return {"id": b["id"], "label": label, "label_zh": label_zh, "district": d["id"], "text": text,
            "text_zh": text_zh, "basis": "census"}


def wet_cities(cities: list[dict], world_i: dict, world: dict) -> set[str]:
    """Ids of cities with a footprint hex on or next to water, or on a mapped river."""
    grid = HexGrid(**world_i["grid"])
    water = world_i["water"]
    river_cells = set()
    for r in world.get("rivers") or []:
        pts = r.get("pts") or []
        for i in range(0, len(pts) - 2, 2):
            x0, y0, x1, y1 = pts[i], pts[i + 1], pts[i + 2], pts[i + 3]
            n = max(1, int(((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5 / 4))
            for k in range(n + 1):
                c = grid.cell_at(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)
                if c is not None and 0 <= c < len(water):
                    river_cells.add(c)
    out = set()
    for c in cities:
        cells = c.get("footprint") or ([c["cell"]] if c.get("cell") is not None else [])
        for cell in cells:
            if cell in river_cells or any(water[n] > 0 for n in [cell, *grid.neighbours(cell)]):
                out.add(c["id"])
                break
    return out


def top_industries(rec: dict, nat: dict) -> list[dict]:
    total, us_total = rec.get(TOTAL_COL), nat.get(TOTAL_COL)
    top = []
    for k in INDUSTRY_COLS:
        emp = jobs_of(rec, [k])
        if emp is None or emp < MIN_JOBS:
            continue
        ilq = lq(emp, total, jobs_of(nat, [k]), us_total)
        if ilq is None:
            continue
        top.append({"naics": k, "emp": emp, "lq": _r(ilq, 2), "avg_pay": None, "oty_pct": None,
                    "suppressed": 0, "lower_bound": False})
    top.sort(key=lambda r: -r["lq"])
    return top[:TOP_INDUSTRIES]


def build() -> None:
    payload = load_interim_payload("abs_census")
    data = payload["data"]
    world_i = load_interim("_world")
    cities = json.loads((WEB_DATA / "cities.json").read_text())
    world = json.loads((WEB_DATA / "world.json").read_text())
    nat = data["AUS"]["AUS"]
    wet = wet_cities(cities, world_i, world)
    out_cities: dict[str, dict | None] = {}
    for c in cities:
        rec = data["SUA"].get(c["id"])
        total = rec.get(TOTAL_COL) if rec else None
        if not total:
            out_cities[c["id"]] = None
            continue
        dists = evaluate(rec, nat, c["id"] in wet)
        out_cities[c["id"]] = {
            "emp": total, "avg_pay": None, "counties": None,
            "top": top_industries(rec, nat), "districts": dists,
            "badge": badge_for(badge_district(dists), bool(c.get("capital")), c.get("name") in STATE_CAPITALS),
        }
    industries = {k: {"title": v[1], "title_zh": v[2], "us_emp": jobs_of(nat, [k])} for k, v in INDUSTRY_COLS.items()}
    year = data.get("year")
    write_web("districts.json", {
        "version": 1,
        "vintage": f"{year} Census, industry of employment (usual residence)",
        "year": year,
        "sources": ["abs_census"],
        "rule": {"min_lq": MIN_LQ, "min_jobs": MIN_JOBS, "min_share": MIN_SHARE, "specialty_lq": SPECIALTY_LQ,
                 "specialty_jobs": SPECIALTY_JOBS, "specialty_share": SPECIALTY_SHARE,
                 "max_per_city": MAX_PER_CITY, "harbor_needs_water": True, "badge_lq": BADGE_LQ,
                 "badge_share": BADGE_SHARE, "text": RULE_TEXT, "text_zh": RULE_TEXT_ZH,
                 "county_note": "No county districts: the Census gives industry by city, not by county.",
                 "county_note_zh": "沒有郡級區：人口普查按城市而非郡提供行業資料。"},
        "catalog": [dict(d) for d in CATALOG],
        "industries": industries,
        "national": {"emp": nat[TOTAL_COL], "avg_pay": None},
        "cities": out_cities,
        "counties": {},
    })


# ---------------------------------------------------------------------------------------------- check


def check(web_dir: Path) -> list[tuple[str, str]]:
    web_dir = Path(web_dir)
    p = web_dir / "districts.json"
    if not p.exists():
        return [("NOTE", "districts.json: missing (optional, skipped)")]
    out: list[tuple[str, str]] = []
    bad = lambda m: out.append(("FAIL", f"districts.json: {m}"))  # noqa: E731
    try:
        doc = json.loads(p.read_text())
    except ValueError as exc:
        return [("FAIL", f"districts.json: invalid JSON ({exc})")]
    if not isinstance(doc, dict):
        return [("FAIL", "districts.json: top level is not an object")]
    for k in ("version", "vintage", "year", "sources", "rule", "catalog", "industries", "national", "cities", "counties"):
        if k not in doc:
            bad(f"missing key {k!r}")
    if out:
        return out
    sp = web_dir / "sources.json"
    if sp.exists() and isinstance(doc["sources"], list):
        try:
            known = {x.get("id") for x in json.loads(sp.read_text()) if isinstance(x, dict)}
        except (ValueError, AttributeError):
            known = None
        if known is not None and set(doc["sources"]) - known:
            out.append(("WARN", f"districts.json: sources missing from sources.json: {sorted(set(doc['sources']) - known)}"))
    if doc["version"] != 1:
        bad(f"version {doc['version']!r} != 1")
    if not isinstance(doc["sources"], list) or not doc["sources"]:
        bad("sources must be a non-empty list")
    if not isinstance(doc["rule"], dict) or not isinstance(doc["rule"].get("text"), str) \
            or not isinstance(doc["rule"].get("text_zh"), str):
        bad("rule.text and rule.text_zh missing")
    cat = doc["catalog"]
    ids = [d.get("id") for d in cat] if isinstance(cat, list) else []
    if ids != IDS:
        bad(f"catalog ids {ids} != {IDS}")
    industries = doc["industries"] if isinstance(doc["industries"], dict) else {}
    for d in cat if isinstance(cat, list) else []:
        for k in ("name", "name_zh", "icon", "color", "naics", "own", "sub", "sub_zh", "badge", "description", "description_zh"):
            if not d.get(k):
                bad(f"catalog {d.get('id')}: missing {k!r}")
        if not (d.get("badge") or {}).get("label_zh"):
            bad(f"catalog {d.get('id')}: badge.label_zh missing")
        for code in d.get("naics") or []:
            if code not in industries:
                bad(f"catalog {d.get('id')}: industry {code!r} not in industries")
    for k, v in industries.items():
        if not v.get("title") or not v.get("title_zh"):
            bad(f"industries.{k}: title and title_zh required")
    city_ids = None
    cp = web_dir / "cities.json"
    if cp.exists():
        try:
            city_ids = {c.get("id") for c in json.loads(cp.read_text()) if isinstance(c, dict)}
        except (ValueError, TypeError, AttributeError):
            city_ids = None
    cities = doc["cities"] if isinstance(doc["cities"], dict) else {}
    if city_ids is not None:
        missing, extra = city_ids - set(cities), set(cities) - city_ids
        if missing:
            bad(f"{len(missing)} cities.json ids missing, e.g. {sorted(missing)[:3]}")
        if extra:
            bad(f"{len(extra)} ids not in cities.json, e.g. {sorted(extra)[:3]}")
    n_null = n_badge = 0
    counts = {i: 0 for i in IDS}
    for cid, row in cities.items():
        if row is None:
            n_null += 1
            continue
        if not isinstance(row.get("emp"), (int, float)) or row["emp"] <= 0:
            bad(f"city {cid}: emp must be a positive number")
        dl = row.get("districts")
        if not isinstance(dl, list) or len(dl) > MAX_PER_CITY:
            bad(f"city {cid}: districts must be a list of at most {MAX_PER_CITY}")
            continue
        for d in dl:
            if d.get("id") not in counts:
                bad(f"city {cid}: unknown district {d.get('id')!r}")
                continue
            counts[d["id"]] += 1
            if d.get("emp") is None or d["emp"] <= 0:
                bad(f"city {cid}: district {d['id']} without workers")
            if d.get("lower_bound") != (d.get("suppressed", 0) > 0):
                bad(f"city {cid}: district {d['id']} lower_bound disagrees with suppressed")
        for t in row.get("top") or []:
            if t.get("naics") not in industries:
                bad(f"city {cid}: top industry {t.get('naics')!r} not in industries")
        b = row.get("badge")
        if b is not None:
            n_badge += 1
            if not b.get("label_zh") or not b.get("text_zh"):
                bad(f"city {cid}: badge needs label_zh and text_zh")
            if not dl or b.get("district") not in {d.get("id") for d in dl}:
                bad(f"city {cid}: badge does not name one of its districts")
        elif dl:
            bad(f"city {cid}: districts but no badge")
    if any(lv == "FAIL" for lv, _ in out):
        return out[:50]
    out.append(("PASS", f"districts.json: {len(cities)} cities ({n_null} without census data), {n_badge} with a city type"))
    out.append(("NOTE", "districts.json: cities per district: " + ", ".join(f"{k} {v}" for k, v in counts.items())))
    return out
