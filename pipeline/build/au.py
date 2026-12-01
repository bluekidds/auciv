"""Shared Australian helpers for the builders (no build(): not a builder).

* Chinese (Traditional) names for the states, the larger cities and a few region words.
* Gold: Gross State Product shared out to sub-state areas by Census total personal income.
* Optional interims: builders tolerate a missing optional source (growth, GSP) and write nulls instead.
"""

from __future__ import annotations

import math

from ..core.geo import MapProjection, Shape, ShapeIndex
from ..core.hexgrid import HexGrid
from ..core.store import INTERIM, load_interim, load_interim_payload
from .yields import total_income

NATIONAL_CAPITAL_SUA = "Canberra - Queanbeyan"

CITY_ZH = {
    "Sydney": "雪梨", "Melbourne": "墨爾本", "Brisbane": "布里斯本", "Perth": "伯斯", "Adelaide": "阿得雷德",
    "Gold Coast": "黃金海岸", "Newcastle": "紐卡索", "Canberra": "坎培拉", "Sunshine Coast": "陽光海岸",
    "Central Coast": "中央海岸", "Wollongong": "臥龍崗", "Geelong": "吉朗", "Hobart": "荷巴特",
    "Townsville": "湯斯維爾", "Cairns": "凱恩斯", "Toowoomba": "圖文巴", "Darwin": "達爾文", "Ballarat": "巴拉瑞特",
    "Bendigo": "本迪戈", "Albury": "奧爾伯里", "Launceston": "朗塞斯頓", "Mackay": "麥凱", "Rockhampton": "洛坎普頓",
    "Bunbury": "班伯里", "Bundaberg": "班德堡", "Coffs Harbour": "科夫斯港", "Hervey Bay": "赫維灣",
    "Wagga Wagga": "沃加沃加", "Shepparton": "謝珀頓", "Mildura": "米爾杜拉", "Port Macquarie": "麥覺理港",
    "Tamworth": "坦沃思", "Orange": "奧蘭治", "Dubbo": "達博", "Geraldton": "傑拉爾頓", "Kalgoorlie": "卡爾古利",
    "Alice Springs": "愛麗絲泉", "Mount Gambier": "甘比爾山", "Whyalla": "懷阿拉", "Bathurst": "巴瑟斯特",
    "Gladstone": "格拉德斯通", "Busselton": "巴瑟爾頓", "Warrnambool": "瓦南布爾", "Devonport": "德文港",
    "Burnie": "伯尼", "Broome": "布魯姆", "Port Hedland": "黑德蘭港", "Karratha": "卡拉薩", "Ballina": "巴利納",
    "Lismore": "利斯莫爾", "Nowra": "瑙拉", "Goulburn": "古爾本", "Armidale": "阿米代爾", "Grafton": "格拉夫頓",
    "Traralgon": "特拉拉爾根", "Warragul": "沃拉古爾", "Horsham": "霍舍姆", "Sale": "塞爾", "Wangaratta": "旺加拉塔",
    "Echuca": "埃丘卡", "Mount Isa": "芒特艾薩", "Maryborough": "馬里伯勒", "Gympie": "金皮", "Warwick": "沃里克",
    "Emerald": "埃默拉爾德", "Bowen": "鮑文", "Port Lincoln": "林肯港", "Port Augusta": "奧古斯塔港",
    "Port Pirie": "皮里港", "Murray Bridge": "默里布里奇", "Victor Harbor": "維克托港", "Albany": "奧爾巴尼",
    "Esperance": "埃斯佩蘭斯", "Ulladulla": "烏拉杜拉", "Batemans Bay": "貝特曼斯灣", "Griffith": "格里菲斯",
    "Broken Hill": "布羅肯希爾", "Kingaroy": "金加羅伊", "Katherine": "凱瑟琳", "Ulverstone": "阿爾弗斯通",
    "Forster": "福斯特", "Taree": "塔里", "Kempsey": "肯普西", "Cessnock": "塞斯諾克", "Lithgow": "利思戈",
    "Mudgee": "瑪吉", "Parkes": "帕克斯", "Moama": "莫阿馬", "Bowral": "鮑勒爾", "Muswellbrook": "馬斯韋爾布魯克",
    "Singleton": "辛格頓", "Morisset": "莫里塞特", "Nelson Bay": "納爾遜灣", "St Georges Basin": "聖喬治盆地",
    "Yeppoon": "耶蓬", "Airlie Beach": "艾爾利海灘", "Bacchus Marsh": "巴克斯沼澤", "Gisborne": "吉斯伯恩",
    "Ocean Grove": "海洋叢林", "Torquay": "托基", "Moe": "莫伊", "Colac": "科拉克", "Portland": "波特蘭",
    "Hamilton": "漢密爾頓", "Swan Hill": "天鵝山", "Castlemaine": "卡斯爾梅恩", "Drysdale": "德萊斯代爾",
    "Busselton - Dunsborough": "巴瑟爾頓", "Ellalong": "埃拉朗", "Kurri Kurri": "庫里庫里",
}

REGION_WORD_ZH = [
    ("Inner South West", "內西南區"), ("Inner West", "內西區"), ("Inner South", "內南區"), ("Inner East", "內東區"),
    ("Inner", "市中心"), ("North West", "西北部"), ("North East", "東北部"), ("South West", "西南部"),
    ("South East", "東南部"), ("Outback", "內陸"), ("North", "北部"), ("South", "南部"), ("East", "東部"),
    ("West", "西部"), ("Central", "中部"),
]


def short_name(sua_name: str) -> str:
    """'Gold Coast - Tweed Heads' → 'Gold Coast'; 'Albury - Wodonga' → 'Albury'."""
    return sua_name.split(" - ")[0].strip()


def city_zh(name: str) -> str | None:
    return CITY_ZH.get(name)


def has_interim(name: str) -> bool:
    return (INTERIM / f"{name}.json").exists()


def optional(name: str):
    return load_interim(name) if has_interim(name) else None


def optional_payload(name: str):
    return load_interim_payload(name) if has_interim(name) else None


class Geo:
    """Projection, grid and point-in-polygon helpers shared by the builders."""

    def __init__(self, world: dict):
        self.world = world
        self.proj = MapProjection(**world["projection"])
        self.grid = HexGrid(**world["grid"])
        self.owner = world["owner"]

    def shape(self, rings) -> Shape:
        return Shape([[self.proj(lon, lat) for lon, lat in r] for r in rings])

    def index(self, shapes, cell_km=60.0) -> ShapeIndex:
        return ShapeIndex(shapes, cell_km=cell_km)

    def offsets(self):
        r = self.grid.radius
        return [(0.0, 0.0)] + [
            (0.6 * r * math.cos(math.radians(60 * k - 30)), 0.6 * r * math.sin(math.radians(60 * k - 30))) for k in range(6)
        ]

    def cell_votes(self, idx: ShapeIndex) -> list[list[int]]:
        """Per land cell, the shape index under each of the 7 sample points (-1 if none)."""
        offs = self.offsets()
        out = []
        for i in range(self.grid.size):
            if self.owner[i] < 0:
                out.append([])
                continue
            cx, cy = self.grid.center(*self.grid.col_row(i))
            out.append([idx.locate(cx + dx, cy + dy) for dx, dy in offs])
        return out


def ring_area(ring) -> float:
    a = 0.0
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        a += x0 * y1 - x1 * y0
    return a / 2


def interior_point(shape: Shape) -> tuple[float, float]:
    """A point inside the largest ring: its centroid if inside, else the nearest ring vertex average fallback."""
    ring = max(shape.rings, key=lambda r: abs(ring_area(r)))
    a = ring_area(ring)
    if abs(a) < 1e-9:
        return ring[0]
    cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        f = x0 * y1 - x1 * y0
        cx += (x0 + x1) * f
        cy += (y0 + y1) * f
    cx, cy = cx / (6 * a), cy / (6 * a)
    if shape.contains(cx, cy):
        return cx, cy
    # Concave outline: scan a horizontal line through the centroid for the widest inside span.
    xs = sorted(x for x, _ in ring)
    best, run = None, []
    n = 60
    for k in range(n + 1):
        x = xs[0] + (xs[-1] - xs[0]) * k / n
        if shape.contains(x, cy):
            run.append(x)
        elif run:
            if best is None or len(run) > len(best):
                best = run
            run = []
    if run and (best is None or len(run) > len(best)):
        best = run
    if best:
        return best[len(best) // 2], cy
    return ring[0]


class Gold:
    """Gold (AUD): state GSP; sub-state areas get GSP × (area income / state income)."""

    def __init__(self, census: dict, gsp: dict | None):
        self.gsp = gsp
        self.year = gsp["year"] if gsp else None
        self.state_income = {code: total_income(rec) for code, rec in census["STE"].items()}

    def state(self, ste_code: str):
        if not self.gsp:
            return None
        return self.gsp["states"].get(ste_code)

    def nation(self):
        if not self.gsp:
            return None
        return self.gsp.get("nation") or sum(v for v in self.gsp["states"].values() if v)

    def area(self, rec: dict, state_shares: dict[str, float]):
        """rec: the area's census record; state_shares: {ste_code: share of the area's people in that state}."""
        if not self.gsp:
            return None
        inc = total_income(rec)
        if inc is None:
            return None
        acc = 0.0
        for code, share in state_shares.items():
            g, si = self.state(code), self.state_income.get(code)
            if g is None or not si:
                return None
            acc += g * inc * share / si
        return acc


# ------------------------------------------------------------------------------------------------ region metrics
# One definition per metric, shared by counties.json (SA4 regions) and lenses.json (hexes), from the 2021 Census.

def _ratio(rec, num, den):
    d = rec.get(den)
    vals = [rec.get(k) for k in num]
    if not d or any(v is None for v in vals):
        return None
    return sum(vals) / d


LOW_INCOME_COLS = ["G17.P_Neg_Nil_income_Tot", "G17.P_1_149_Tot", "G17.P_150_299_Tot", "G17.P_300_399_Tot"]
TRANSIT_COLS = ["G62.One_method_Train_P", "G62.One_method_Bus_P", "G62.One_method_Ferry_P",
                "G62.One_met_Tram_or_lt_rail_P", "G62.Two_methods_Train_Tot_P", "G62.Two_methods_Bus_Tot_P"]
COMMUTERS = "G62.Tot_P"


def low_income(rec):
    stated = (rec.get("G17.P_Tot_Tot") or 0) - (rec.get("G17.P_PI_NS_ns_Tot") or 0)
    vals = [rec.get(c) for c in LOW_INCOME_COLS]
    if stated <= 0 or any(v is None for v in vals):
        return None
    return sum(vals) / stated


def transit(rec):
    out_ = (rec.get(COMMUTERS) or 0) - (rec.get("G62.Worked_home_P") or 0) - (rec.get("G62.Did_not_go_to_work_P") or 0)
    vals = [rec.get(c) or 0 for c in TRANSIT_COLS]
    return sum(vals) / out_ if out_ > 0 else None


def degree(rec):
    return _ratio(rec, ["G43.non_sch_qual_PostGrad_Dgre_P", "G43.non_sch_qual_Gr_Dip_Gr_Crt_P",
                        "G43.non_sch_qual_Bchelr_Degree_P"], "G43.P_15_yrs_over_P")


def homeownership(rec):
    d = rec.get("G37.Total_Total")
    if not d:
        return None
    return ((rec.get("G37.O_OR_Total") or 0) + (rec.get("G37.O_MTG_Total") or 0)) / d


def unemployment(rec):
    return _ratio(rec, ["G43.lfs_Unmplyed_lookng_for_wrk_P"], "G43.lfs_Tot_LF_P")


def hh_income(rec):
    w = rec.get("G02.Median_tot_hhd_inc_weekly")
    return w * 52 if w else None


def rent_month(rec):
    w = rec.get("G02.Median_rent_weekly")
    return round(w * 52 / 12) if w else None


C21 = "2021 Census"
# key → (function, lens id or None, field/lens metadata). Lens ids follow the original project where the idea matches.
METRICS = {
    "income": (hh_income, "income", {
        "group": "prosperity", "name": "Income", "name_zh": "收入", "icon": "l-income", "emoji": "💵",
        "unit": "median household income, AUD / year", "unit_zh": "家戶所得中位數（澳元／年）", "format": "usd",
        "scale": "linear", "higher_is": "good", "ramp": ["#3a1c0b", "#7a4413", "#b8781f", "#e3b23c", "#f6e27f", "#fffbe0"],
        "description": f"Median total household income (weekly × 52), {C21} G02.",
        "description_zh": "家戶總所得中位數（週所得 × 52），2021 年人口普查 G02。"}),
    "rent": (rent_month, "rent", {
        "group": "prosperity", "name": "Rent", "name_zh": "租金", "icon": "l-home", "emoji": "🏠",
        "unit": "median rent, AUD / month", "unit_zh": "租金中位數（澳元／月）", "format": "usd", "scale": "linear",
        "higher_is": "neutral", "ramp": ["#0b2a2e", "#165a5c", "#2f8f83", "#7cc29a", "#d4ecb0", "#ffffe0"],
        "description": f"Median weekly rent of rented dwellings × 52 / 12, {C21} G02.",
        "description_zh": "租屋週租金中位數 × 52 / 12，2021 年人口普查 G02。"}),
    "poverty": (low_income, "poverty", {
        "group": "prosperity", "name": "Low income", "name_zh": "低所得", "icon": "l-poverty", "emoji": "🥣",
        "unit": "share of people 15+ on under $400 a week", "unit_zh": "15 歲以上週所得低於 400 澳元的比例",
        "format": "pct", "scale": "linear", "higher_is": "bad",
        "ramp": ["#03051a", "#4c1d4b", "#a11a5b", "#e83f3f", "#f69c73", "#faebdd"],
        "description": f"Share of people aged 15+ (who stated an income) with a total personal income under $400 a week, {C21} G17. Australia has no official poverty line; this is a simple low-income share and counts students and retirees.",
        "description_zh": "15 歲以上（有申報所得者）個人週總所得低於 400 澳元的比例，2021 年人口普查 G17。澳洲沒有官方貧窮線，這是簡單的低所得比例，包含學生與退休者。"}),
    "homeownership": (homeownership, "homeownership", {
        "group": "prosperity", "name": "Home ownership", "name_zh": "自有住宅", "icon": "l-home", "emoji": "🔑",
        "unit": "share of occupied dwellings owned", "unit_zh": "自有住宅比例", "format": "pct", "scale": "linear",
        "higher_is": "neutral", "ramp": ["#1a1033", "#3b2a6b", "#5f4ea0", "#8a7fc8", "#bdb5e6", "#f0ecff"],
        "description": f"Occupied private dwellings owned outright or with a mortgage, {C21} G37.",
        "description_zh": "完全自有或有房貸的自住私人住宅比例，2021 年人口普查 G37。"}),
    "unemployment": (unemployment, "unemployment", {
        "group": "prosperity", "name": "Unemployment", "name_zh": "失業率", "icon": "l-poverty", "emoji": "📉",
        "unit": "share of the labour force", "unit_zh": "占勞動力比例", "format": "pct", "scale": "linear",
        "higher_is": "bad", "ramp": ["#04121f", "#123a5a", "#24679a", "#4e97c9", "#9cc8e6", "#e8f4fb"],
        "description": f"Unemployed people looking for work ÷ labour force, {C21} G43 (August 2021, during COVID-19 lockdowns in NSW, VIC and the ACT).",
        "description_zh": "失業且正在找工作者 ÷ 勞動力，2021 年人口普查 G43（2021 年 8 月，新南威爾斯州、維多利亞州與首都領地正值新冠封城）。"}),
    "median_age": (lambda r: r.get("G02.Median_age_persons"), "age", {
        "group": "people", "name": "Median age", "name_zh": "年齡中位數", "icon": "l-age", "emoji": "🎂",
        "unit": "years", "unit_zh": "歲", "format": "years", "scale": "linear", "higher_is": "neutral",
        "ramp": ["#00224e", "#35456c", "#666970", "#948e77", "#c8b866", "#fee838"],
        "description": f"Median age of residents, {C21} G02.", "description_zh": "居民年齡中位數，2021 年人口普查 G02。"}),
    "foreign_born": (lambda r: _ratio(r, ["G01.Birthplace_Elsewhere_P"], "G01.Tot_P_P"), "foreign_born", {
        "group": "people", "name": "Born overseas", "name_zh": "海外出生", "icon": "l-people", "emoji": "🌏",
        "unit": "share of residents", "unit_zh": "占居民比例", "format": "pct", "scale": "linear", "higher_is": "neutral",
        "ramp": ["#10161f", "#1f3b57", "#2f6a8f", "#4f9cc0", "#9fd0e0", "#eefaff"],
        "description": f"Residents born outside Australia, {C21} G01.", "description_zh": "在澳洲以外出生的居民比例，2021 年人口普查 G01。"}),
    "indigenous": (lambda r: _ratio(r, ["G01.Indigenous_P_Tot_P"], "G01.Tot_P_P"), "indigenous", {
        "group": "people", "name": "First Nations", "name_zh": "原住民", "icon": "l-people", "emoji": "🪃",
        "unit": "share of residents", "unit_zh": "占居民比例", "format": "pct", "scale": "linear", "higher_is": "neutral",
        "ramp": ["#1a0d06", "#4a2210", "#86411c", "#c26a2c", "#e8a45a", "#fbe3bd"],
        "description": f"Residents who identify as Aboriginal and/or Torres Strait Islander, {C21} G01.",
        "description_zh": "自我認同為原住民及／或托雷斯海峽島民的居民比例，2021 年人口普查 G01。"}),
    "other_language": (lambda r: _ratio(r, ["G01.Lang_used_home_Oth_Lang_P"], "G01.Tot_P_P"), "language", {
        "group": "people", "name": "Other language at home", "name_zh": "在家使用非英語", "icon": "l-people", "emoji": "🗣️",
        "unit": "share of residents", "unit_zh": "占居民比例", "format": "pct", "scale": "linear", "higher_is": "neutral",
        "ramp": ["#120f1f", "#2d2550", "#4c3f85", "#7466b5", "#aaa0dc", "#ecebff"],
        "description": f"Residents who use a language other than English at home, {C21} G01.",
        "description_zh": "在家使用英語以外語言的居民比例，2021 年人口普查 G01。"}),
    "bachelors": (degree, "degrees", {
        "group": "knowledge", "name": "Degrees", "name_zh": "大學學歷", "icon": "l-degrees", "emoji": "🎓",
        "unit": "share of people 15+ with a bachelor's or higher", "unit_zh": "15 歲以上具學士以上學歷比例",
        "format": "pct", "scale": "linear", "higher_is": "good",
        "ramp": ["#0d0887", "#5c01a6", "#9c179e", "#cc4778", "#ed7953", "#fdb42f"],
        "description": f"People aged 15+ whose highest qualification is a bachelor's degree, graduate diploma or certificate, or postgraduate degree, {C21} G43.",
        "description_zh": "15 歲以上最高學歷為學士、研究所文憑／證書或碩博士者的比例，2021 年人口普查 G43。"}),
    "transit": (transit, "transit", {
        "group": "life", "name": "Public transport", "name_zh": "大眾運輸通勤", "icon": "l-commute", "emoji": "🚆",
        "unit": "share of commuters", "unit_zh": "占通勤者比例", "format": "pct", "scale": "linear", "higher_is": "neutral",
        "ramp": ["#0e1116", "#1d3340", "#245e6b", "#2f8f8a", "#7cc7a4", "#e3f7d0"],
        "description": f"People who travelled to work on census day by train, bus, ferry or tram (alone or with one other mode), of those who travelled to work, {C21} G62. Census day fell in COVID-19 lockdowns in Sydney, Melbourne and Canberra, which lowers transit use there.",
        "description_zh": "普查日搭火車、公車、渡輪或電車（單獨或搭配另一種方式）通勤者占實際通勤者比例，2021 年人口普查 G62。普查日雪梨、墨爾本與坎培拉正值封城，當地大眾運輸比例偏低。"}),
    "work_from_home": (lambda r: _ratio(r, ["G62.Worked_home_P"], "G62.Tot_P"), "wfh", {
        "group": "life", "name": "Worked from home", "name_zh": "在家工作", "icon": "l-commute", "emoji": "🏡",
        "unit": "share of employed people", "unit_zh": "占就業者比例", "format": "pct", "scale": "linear",
        "higher_is": "neutral", "ramp": ["#14110c", "#3b2f1c", "#6d5630", "#a8874c", "#d8bd7d", "#fbf1d2"],
        "description": f"Employed people who worked at home on census day, {C21} G62.",
        "description_zh": "普查日在家工作的就業者比例，2021 年人口普查 G62。"}),
}


def region_values(rec: dict) -> dict:
    out = {}
    for key, (fn, _lid, meta) in METRICS.items():
        v = fn(rec) if rec else None
        if v is not None:
            # ABS perturbs small counts, so a ratio in a tiny area can exceed 1: clamp shares to 0..1.
            v = round(min(1.0, max(0.0, v)), 4) if meta["format"] == "pct" else round(v, 1)
        out[key] = v
    return out
