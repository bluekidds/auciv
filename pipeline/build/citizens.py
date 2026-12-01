"""Citizens: each city's mix of people for the City View's person icons, from the 2021 Census (abs_census).

Five rows per city, with the same keys, order and shapes as the original (US) file so the frontend draws them
unchanged; labels are Australian and every label has a `_zh` twin:

* workforce: employed people by ANZSCO major occupation group (G60) onto the figure keys
  executive = Managers, scholar = Professionals, engineer = Technicians & trades workers, service = Community &
  personal service workers, clerk = Clerical & administrative plus Sales workers, maker = Machinery operators &
  drivers, builder = Labourers. (Healers and farmers have no ANZSCO group of their own, so they are not listed.)
* age: residents by age (G04 single years 0-79 plus the 80+ bands).
* commute: employed people by main way of getting to work (G62); a trip with several methods goes to the mode
  of its first leg in the table's own grouping (see COMMUTE_*).
* education: adults 25+ by highest non-school qualification (G49).
* nativity: residents by place of birth (G01, G09). The US keys are reused: born_in_state = born in Australia,
  other_state = born in the UK, Ireland or New Zealand, native_abroad = born in China, India, the Philippines or
  Vietnam, foreign_born = born in any other country. The row's `foreign_born` is the whole overseas-born share.

Icon counts (`figures`) use largest-remainder rounding, so each row's figures add up exactly. A row whose census
columns are missing is null, never zeros. `specialists` lists categories whose share is at least SPECIALIST_HIGH or
at most SPECIALIST_LOW times the national share (see RULE text).
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

from ..core.paths import WEB_DATA
from ..core.store import load_interim_payload, write_web

REQUIRES = ["abs_census", "cities.json"]
PRODUCES = ["citizens.json"]

FIGURES = {"workforce": 20, "age": 10, "commute": 10}
SPECIALIST_HIGH = 1.5
SPECIALIST_LOW = 0.67
MIN_SHARE = 0.01
MAX_HIGH, MAX_LOW = 4, 2


def _g(key, label, label_zh, icon, cols, lines):
    """A category: `cols` are census columns added up (or a callable record -> number)."""
    return {"key": key, "label": label, "label_zh": label_zh, "icon": icon, "lines": lines, "_cols": cols}


G60 = "G60.P_Tot_"
GROUPS = {
    "workforce": [
        _g("executive", "Managers", "經理", "c-executive", [G60 + "Managers"], "G60 Managers"),
        _g("engineer", "Technicians & trades workers", "技術員及技工", "c-engineer",
           [G60 + "TechnicTrades_W"], "G60 Technicians and trades workers"),
        _g("scholar", "Professionals", "專業人士", "c-scholar", [G60 + "Professionals"], "G60 Professionals"),
        _g("service", "Community & personal service workers", "社區及個人服務人員", "c-service",
           [G60 + "CommunPersnlSvc_W"], "G60 Community and personal service workers"),
        _g("clerk", "Clerical, administrative & sales workers", "文書行政及銷售人員", "c-clerk",
           [G60 + "ClericalAdminis_W", G60 + "Sales_W"], "G60 Clerical and administrative + Sales workers"),
        _g("builder", "Labourers", "勞工", "c-builder", [G60 + "Labourers"], "G60 Labourers"),
        _g("maker", "Machinery operators & drivers", "機械操作員及司機", "c-maker",
           [G60 + "Mach_oper_drivers"], "G60 Machinery operators and drivers"),
    ],
    "age": [
        _g("child", "Children (under 18)", "兒童（18 歲以下）", "c-child", ("age", 0, 17), "G04 ages 0-17"),
        _g("young", "Young adults (18-34)", "青年（18-34 歲）", "c-young", ("age", 18, 34), "G04 ages 18-34"),
        _g("midlife", "Middle-aged (35-64)", "中年（35-64 歲）", "c-midlife", ("age", 35, 64), "G04 ages 35-64"),
        _g("elder", "Older people (65+)", "長者（65 歲以上）", "c-elder", ("age", 65, 200), "G04 ages 65 and over"),
    ],
    "commute": [
        _g("drove_alone", "Car as driver", "自行駕車", "c-car", "commute:drive", "G62 car as driver (alone or with another leg)"),
        _g("carpool", "Car as passenger", "乘搭私家車", "c-carpool", "commute:pass", "G62 car as passenger"),
        _g("transit", "Public transport", "公共交通", "c-transit", "commute:transit", "G62 train, bus, tram, ferry"),
        _g("walk", "Walk only", "步行", "c-walk", "commute:walk", "G62 walked only"),
        _g("other", "Bike, motorbike, taxi & other", "單車、電單車、的士及其他", "c-bike", "commute:other",
           "G62 everything else"),
        _g("home", "Work from home", "在家工作", "c-home", "commute:home", "G62 worked at home"),
    ],
    "education": [
        _g("less_than_hs", "No post-school qualification", "沒有學校以外的學歷", "c-edu0", "edu:none",
           "G01 population 25+ minus G49 qualified 25+"),
        _g("high_school", "Certificate I-IV", "證書 I-IV 級", "c-edu1", ["G49.P_Cert_Lev_Tot_{}"], "G49 Certificate levels"),
        _g("some_college", "Diploma or advanced diploma", "文憑或高級文憑", "c-edu2", ["G49.P_AdvDip_and_Dip_{}"],
           "G49 Advanced diploma and diploma"),
        _g("bachelors", "Bachelor degree", "學士學位", "c-edu3", ["G49.P_BachDeg_{}"], "G49 Bachelor degree"),
        _g("graduate", "Postgraduate degree or graduate diploma", "研究院學位或研究生文憑", "c-edu4",
           ["G49.P_PGrad_Deg_{}", "G49.P_GradDip_and_GradCert_{}"], "G49 Postgraduate + Graduate diploma/certificate"),
    ],
    "nativity": [
        _g("born_in_state", "Born in Australia", "在澳洲出生", "c-local", ["G01.Birthplace_Australia_P"], "G01 born in Australia"),
        _g("other_state", "Born in the UK, Ireland or New Zealand", "在英國、愛爾蘭或紐西蘭出生", "c-newcomer",
           ["G09.P_{}_Tot".format(c) for c in ("England", "Scotland", "Wales", "Ireland", "New_Zealand")],
           "G09 England, Scotland, Wales, Ireland, New Zealand"),
        _g("native_abroad", "Born in China, India, the Philippines or Vietnam", "在中國、印度、菲律賓或越南出生", "c-abroad",
           ["G09.P_{}_Tot".format(c) for c in ("China", "India", "Philippines", "Vietnam")],
           "G09 China, India, Philippines, Vietnam"),
        _g("foreign_born", "Born in another country", "在其他國家出生", "c-immigrant", "nat:other",
           "G01 born elsewhere minus the two groups above"),
    ],
}
ROW_LABELS = {
    "workforce": "Employed people by occupation (usual residence)",
    "age": "Residents by age",
    "commute": "Employed people by how they get to work",
    "education": "Adults 25+ by highest non-school qualification",
    "nativity": "Residents by place of birth",
}
ROW_LABELS_ZH = {
    "workforce": "按職業劃分的就業人口（以居住地計）",
    "age": "按年齡劃分的居民",
    "commute": "就業人口的通勤方式",
    "education": "25 歲以上成年人的最高非學校學歷",
    "nativity": "按出生地劃分的居民",
}

_AGE_RE = re.compile(r"^G04\.Age_yr_(\d+)_P$")
_COMMUTE = {
    "drive": ["G62.One_method_Car_as_driver_P", "G62.Two_methods_Bus_Car_as_drvr_P", "G62.Two_methods_Trn_Car_as_drvr_P"],
    "pass": ["G62.One_method_Car_as_passenger_P", "G62.Two_methods_Bus_Car_as_pass_P", "G62.Two_methods_Trn_Car_as_pass_P"],
    "transit": ["G62.One_method_Train_P", "G62.One_method_Bus_P", "G62.One_met_Tram_or_lt_rail_P",
                "G62.One_method_Ferry_P", "G62.Two_methods_Train_Bus_P", "G62.Two_methods_Train_Ferry_P",
                "G62.Two_methods_Train_Other_P", "G62.Two_methods_Bus_Ferry_P", "G62.Two_methods_Bus_Other_P",
                "G62.Two_mt_trn_Trm_or_lt_rail_P", "G62.Two_mth_Bu_Trm_or_lt_rail_P", "G62.Three_meth_Tot_three_meth_P"],
    "walk": ["G62.One_method_Walked_only_P"],
    "home": ["G62.Worked_home_P"],
}


def largest_remainder(values: dict[str, float], n: int) -> dict[str, int]:
    """Integer counts summing exactly to n, proportional to `values` (Hamilton's method; deterministic ties)."""
    keys = list(values)
    vals = [max(0.0, float(values[k] or 0)) for k in keys]
    total = sum(vals)
    if total <= 0 or n <= 0:
        return {k: 0 for k in keys}
    quotas = [v * n / total for v in vals]
    base = [math.floor(q) for q in quotas]
    left = n - sum(base)
    order = sorted(range(len(keys)), key=lambda i: (-(quotas[i] - base[i]), -vals[i], i))
    for i in order[:left]:
        base[i] += 1
    return dict(zip(keys, base))


def _sum(rec: dict, cols: list[str]) -> float | None:
    out = 0.0
    for c in cols:
        v = rec.get(c)
        if v is None:
            return None
        out += v
    return out


def _counts(rec: dict, name: str) -> tuple[float, dict[str, float]] | None:
    """(total, {key: count}) for one row, or None when a needed column is missing."""
    gs = GROUPS[name]
    if name == "age":
        ages = {int(m.group(1)): v for k, v in rec.items() if (m := _AGE_RE.match(k)) and v is not None}
        tail = _sum(rec, [f"G04.Age_yr_{b}_P" for b in ("80_84", "85_89", "90_94", "95_99", "100_yr_over")])
        if len(ages) < 80 or tail is None:  # G04 has single years 0-79 and five-year bands above
            return None
        ages[80] = tail
        counts = {g["key"]: sum(v for a, v in ages.items() if g["_cols"][1] <= a <= g["_cols"][2]) for g in gs}
        return sum(counts.values()), counts
    if name == "commute":
        parts = {m: _sum(rec, cols) for m, cols in _COMMUTE.items()}
        tot, dng, ns = rec.get("G62.Tot_P"), rec.get("G62.Did_not_go_to_work_P"), rec.get("G62.Method_travel_to_work_ns_P")
        if None in parts.values() or tot is None or dng is None or ns is None:
            return None
        total = tot - dng - ns
        rest = max(total - sum(parts.values()), 0.0)
        counts = {"drove_alone": parts["drive"], "carpool": parts["pass"], "transit": parts["transit"],
                  "walk": parts["walk"], "other": rest, "home": parts["home"]}
        return sum(counts.values()), counts
    if name == "education":
        pop = _sum(rec, [f"G01.Age_{a}_P" for a in ("25_34_yr", "35_44_yr", "45_54_yr", "55_64_yr", "65_74_yr", "75_84_yr", "85ov")])
        if pop is None or pop <= 0:
            return None
        counts = {}
        for g in gs:
            if g["_cols"] == "edu:none":
                continue
            tot = _sum(rec, [c.format("Total") for c in g["_cols"]])
            young = sum(rec.get(c.format("15_24")) or 0 for c in g["_cols"])  # no 15-24 column: nobody that young
            if tot is None:
                return None
            counts[g["key"]] = max(tot - young, 0.0)
        counts = {"less_than_hs": max(pop - sum(counts.values()), 0.0), **counts}
        return pop, counts
    if name == "nativity":
        aus, els = rec.get("G01.Birthplace_Australia_P"), rec.get("G01.Birthplace_Elsewhere_P")
        if aus is None or els is None:
            return None
        counts = {}
        for g in gs:
            if g["_cols"] == "nat:other":
                continue
            v = _sum(rec, g["_cols"])
            if v is None:
                return None
            counts[g["key"]] = v
        counts["foreign_born"] = max(els - counts["other_state"] - counts["native_abroad"], 0.0)
        return aus + els, counts
    # workforce
    counts = {}
    for g in gs:
        v = _sum(rec, g["_cols"])
        if v is None:
            return None
        counts[g["key"]] = v
    return sum(counts.values()), counts


def row(rec: dict | None, name: str) -> dict | None:
    if not rec:
        return None
    got = _counts(rec, name)
    if got is None or got[0] <= 0:
        return None
    total, raw = got
    counts = {k: round(v) for k, v in raw.items()}
    out = {"total": round(total), "counts": counts, "shares": {k: round(v / total, 3) for k, v in raw.items()}}
    if name in FIGURES:
        out["figures"] = largest_remainder(counts, FIGURES[name])
    if name == "age":
        med = rec.get("G02.Median_age_persons")
        out["median"] = round(med, 1) if med is not None else None
    if name == "education":
        out["bachelors_plus"] = round((counts["bachelors"] + counts["graduate"]) / total, 4)
    if name == "nativity":
        out["foreign_born"] = round(1 - counts["born_in_state"] / total, 3)
        out["born_in_state"] = out["shares"]["born_in_state"]
    return out


def specialists(r: dict, nat: dict) -> list[dict]:
    hi, lo = [], []
    for name in GROUPS:
        a, b = r.get(name), nat.get(name)
        if not a or not b:
            continue
        for k, n in a["counts"].items():
            s, ns = n / a["total"], b["counts"][k] / b["total"]
            if not ns or (s < MIN_SHARE and ns < MIN_SHARE):
                continue
            ratio = s / ns
            item = {"row": name, "key": k, "share": round(s, 3), "national": round(ns, 3), "ratio": round(ratio, 2)}
            if ratio >= SPECIALIST_HIGH:
                hi.append(item)
            elif ratio <= SPECIALIST_LOW:
                lo.append(item)
    hi.sort(key=lambda x: -x["ratio"])
    lo.sort(key=lambda x: x["ratio"])
    return hi[:MAX_HIGH] + lo[:MAX_LOW]


def full_row(rec: dict | None, nat: dict | None, reliable: bool = True) -> dict | None:
    parts = {name: row(rec, name) for name in GROUPS}
    if all(v is None for v in parts.values()):
        return None
    if nat is not None:
        parts["specialists"] = specialists(parts, nat)
    parts["reliable"] = reliable
    return parts


RULE_TEXT = (
    f"Figures are rounded with the largest-remainder method so each row adds up exactly. A specialist is a "
    f"category whose share is at least {SPECIALIST_HIGH:g}x or at most {SPECIALIST_LOW:g}x the Australian share "
    f"(categories under {MIN_SHARE:.0%} both here and nationally are skipped); up to {MAX_HIGH} over- and {MAX_LOW} "
    f"under-represented are listed. Workforce counts people by where they live, not where they work, and merges "
    f"clerical and sales workers. Commute shares are of employed people who reported how they travelled. Education "
    f"counts adults 25+ and puts people with no or an unstated qualification together. The Census counts everyone, "
    f"so no city is marked unreliable."
)
RULE_TEXT_ZH = (
    f"圖示採最大餘數法取整，使每一列的總和準確無誤。「特色」指其比例達全國比例 {SPECIALIST_HIGH:g} 倍以上或 "
    f"{SPECIALIST_LOW:g} 倍以下的類別（本市與全國比例均低於 {MIN_SHARE:.0%} 者略去）；最多列出 {MAX_HIGH} 項偏高、"
    f"{MAX_LOW} 項偏低。職業人數以居住地計，並將文書行政與銷售合併；通勤比例以已申報交通方式的就業人口為基數；"
    f"學歷以 25 歲以上成年人計，無學歷與未說明者合併。人口普查為全面統計，故不標示任何城市為不可靠。"
)


def build() -> None:
    payload = load_interim_payload("abs_census")
    data = payload["data"]
    cities = json.loads((WEB_DATA / "cities.json").read_text())
    national = full_row(data["AUS"]["AUS"], None)
    if national is None:
        raise ValueError("abs_census has no national row for the citizen tables")
    national.pop("reliable", None)
    national["specialists"] = []
    out = {c["id"]: full_row(data["SUA"].get(c["id"]), national) for c in cities}
    groups = {name: [{k: v for k, v in g.items() if k != "_cols"} for g in gs] for name, gs in GROUPS.items()}
    year = data.get("year")
    write_web("citizens.json", {
        "version": 1,
        "vintage": f"{year} Census",
        "year": year,
        "sources": ["abs_census"],
        "figures": dict(FIGURES),
        "rows": dict(ROW_LABELS),
        "rows_zh": dict(ROW_LABELS_ZH),
        "groups": groups,
        "rule": {"specialist_high": SPECIALIST_HIGH, "specialist_low": SPECIALIST_LOW, "min_share": MIN_SHARE,
                 "max_high": MAX_HIGH, "max_low": MAX_LOW, "text": RULE_TEXT, "text_zh": RULE_TEXT_ZH},
        "national": national,
        "cities": out,
    })


# ---------------------------------------------------------------------------------------------- check


def _check_row(cid: str, r: dict, bad) -> None:
    for name in GROUPS:
        if name not in r:
            bad(f"{cid}: missing row {name!r}")
            continue
        v = r[name]
        if v is None:
            continue
        keys = [g["key"] for g in GROUPS[name]]
        if list(v.get("counts", {})) != keys or list(v.get("shares", {})) != keys:
            bad(f"{cid}: {name} categories differ from groups")
            continue
        if any(x is None or x < 0 for x in v["counts"].values()):
            bad(f"{cid}: {name} has negative or null counts")
        if abs(sum(v["counts"].values()) - v["total"]) > max(2, 0.001 * v["total"]):
            bad(f"{cid}: {name} counts sum {sum(v['counts'].values())} != total {v['total']}")
        if name in FIGURES:
            f = v.get("figures") or {}
            if list(f) != keys or sum(f.values()) != FIGURES[name]:
                bad(f"{cid}: {name} figures must cover every category and sum to {FIGURES[name]}")


def check(web_dir: Path) -> list[tuple[str, str]]:
    web_dir = Path(web_dir)
    p = web_dir / "citizens.json"
    if not p.exists():
        return [("NOTE", "citizens.json: missing (optional, skipped)")]
    out: list[tuple[str, str]] = []
    bad = lambda m: out.append(("FAIL", f"citizens.json: {m}"))  # noqa: E731
    try:
        doc = json.loads(p.read_text())
    except ValueError as exc:
        return [("FAIL", f"citizens.json: invalid JSON ({exc})")]
    if not isinstance(doc, dict):
        return [("FAIL", "citizens.json: top level is not an object")]
    for k in ("version", "vintage", "year", "sources", "figures", "groups", "national", "cities"):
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
            out.append(("WARN", f"citizens.json: sources missing from sources.json: {sorted(set(doc['sources']) - known)}"))
    if doc["version"] != 1:
        bad(f"version {doc['version']!r} != 1")
    if doc["figures"] != FIGURES:
        bad(f"figures {doc['figures']} != {FIGURES}")
    for name, gs in GROUPS.items():
        got = [g.get("key") for g in doc["groups"].get(name, [])]
        if got != [g["key"] for g in gs]:
            bad(f"groups.{name} keys {got} differ from the contract")
        for g in doc["groups"].get(name, []):
            if not g.get("label") or not g.get("label_zh") or not g.get("lines"):
                bad(f"groups.{name}.{g.get('key')}: label, label_zh and lines are required")
    if not isinstance(doc["national"], dict):
        bad("national row missing")
    else:
        _check_row("national", doc["national"], bad)
    cities = doc["cities"] if isinstance(doc["cities"], dict) else {}
    cp = web_dir / "cities.json"
    if cp.exists():
        try:
            ids = {c.get("id") for c in json.loads(cp.read_text()) if isinstance(c, dict)}
        except (ValueError, TypeError, AttributeError):
            ids = None
        if ids is not None:
            if ids - set(cities):
                bad(f"{len(ids - set(cities))} cities.json ids missing, e.g. {sorted(ids - set(cities))[:3]}")
            if set(cities) - ids:
                bad(f"{len(set(cities) - ids)} ids not in cities.json")
    n_null = 0
    row_null = {name: 0 for name in GROUPS}
    for cid, r in cities.items():
        if r is None:
            n_null += 1
            continue
        _check_row(cid, r, bad)
        for name in GROUPS:
            if r.get(name) is None:
                row_null[name] += 1
        if not isinstance(r.get("reliable"), bool):
            bad(f"{cid}: reliable must be a boolean")
    if any(lv == "FAIL" for lv, _ in out[:50]):
        return out[:50]
    out.append(("PASS", f"citizens.json: {len(cities)} cities, {n_null} with no census citizen tables"))
    out.append(("NOTE", "citizens.json: cities without a row: " + ", ".join(f"{k} {v}" for k, v in row_null.items())))
    return out
