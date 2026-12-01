"""The game-concept → real-data mapping, in one place (Australian edition).

Each yield is defined once here and exported to the browser, so the UI and the Almanac always describe exactly what
was computed. Food, Production, Science and Culture count employed people by industry of employment (ANZSIC
division) where they live (2021 Census, table G54). Gold is economic output in Australian dollars: the state's Gross
State Product (ABS State Accounts), and for regions and cities the state's GSP shared out by their share of the state's
total personal income (2021 Census, table G17) - a modelled estimate, labelled as such.
"""

from __future__ import annotations

# ANZSIC 2006 divisions → 2021 Census G54 person-total columns. Keys reuse the original project's industry keys so the
# frontend's industry icons and colours keep working.
INDUSTRY_COLS = {
    "agriculture": ("G54.P_Ag_For_Fshg_Tot", "Agriculture, forestry & fishing", "農林漁業"),
    "mining": ("G54.P_Mining_Tot", "Mining", "礦業"),
    "manufacturing": ("G54.P_Manufact_Tot", "Manufacturing", "製造業"),
    "utilities": ("G54.P_El_Gas_Wt_Waste_Tot", "Electricity, gas, water & waste services", "電力、燃氣、水與廢棄物服務"),
    "construction": ("G54.P_Constru_Tot", "Construction", "營造業"),
    "wholesale": ("G54.P_WhlesaleTde_Tot", "Wholesale trade", "批發業"),
    "retail": ("G54.P_RetTde_Tot", "Retail trade", "零售業"),
    "accommodation": ("G54.P_Accom_food_Tot", "Accommodation & food services", "住宿及餐飲業"),
    "transportation": ("G54.P_Trans_post_wrehsg_Tot", "Transport, postal & warehousing", "運輸、郵政及倉儲業"),
    "information": ("G54.P_Info_media_teleco_Tot", "Information media & telecommunications", "資訊媒體及電信業"),
    "finance": ("G54.P_Fin_Insur_Tot", "Financial & insurance services", "金融及保險業"),
    "real_estate": ("G54.P_RtnHir_REst_Tot", "Rental, hiring & real estate services", "租賃及不動產業"),
    "professional": ("G54.P_Pro_scien_tec_Tot", "Professional, scientific & technical services", "專業、科學及技術服務業"),
    "admin": ("G54.P_Admin_supp_Tot", "Administrative & support services", "行政及支援服務業"),
    "public_admin": ("G54.P_Public_admin_sfty_Tot", "Public administration & safety", "公共行政及安全"),
    "education": ("G54.P_Educ_trng_Tot", "Education & training", "教育及訓練"),
    "health": ("G54.P_HlthCare_SocAs_Tot", "Health care & social assistance", "醫療保健及社會援助"),
    "arts": ("G54.P_Art_recn_Tot", "Arts & recreation services", "藝術及休閒服務"),
    "other": ("G54.P_Oth_scs_Tot", "Other services", "其他服務業"),
}
INDUSTRIES = {k: v[1] for k, v in INDUSTRY_COLS.items()}
INDUSTRIES_ZH = {k: v[2] for k, v in INDUSTRY_COLS.items()}

CENSUS = "2021 Census G54"
YIELDS = [
    {
        "key": "food", "icon": "y-food", "emoji": "🌾", "label": "Food", "label_zh": "糧食", "color": "#7fbf3f",
        "unit": "workers", "industries": ["agriculture"],
        "description": f"Employed people in agriculture, forestry & fishing, counted where they live ({CENSUS}).",
        "description_zh": "從事農業、林業及漁業的就業人口，以居住地計（2021 年人口普查 G54）。",
    },
    {
        "key": "production", "icon": "y-production", "emoji": "⚙️", "label": "Production", "label_zh": "生產力",
        "color": "#d9823b", "unit": "workers", "industries": ["manufacturing", "construction", "mining"],
        "description": f"Employed people in manufacturing, construction and mining, counted where they live ({CENSUS}).",
        "description_zh": "從事製造業、營造業及礦業的就業人口，以居住地計（2021 年人口普查 G54）。",
    },
    {
        "key": "gold", "icon": "y-gold", "emoji": "💰", "label": "Gold", "label_zh": "金幣", "color": "#f2c94c",
        "unit": "usd", "currency": "AUD", "industries": [],
        "description": "Economic output per year in current Australian dollars. States: Gross State Product (ABS "
        "Australian National Accounts: State Accounts). Regions and cities: their state's GSP shared out by their "
        "share of the state's total personal income in the 2021 Census (G17) — a modelled estimate, not an official "
        "regional GDP.",
        "description_zh": "每年經濟產出（當期澳元）。州：州生產總值（ABS 國民帳戶：州帳）。區域與城市：依其占該州"
        "2021 年人口普查個人總所得（G17）的比例分配州生產總值，屬模型估計，並非官方區域 GDP。",
    },
    {
        "key": "science", "icon": "y-science", "emoji": "🔬", "label": "Science", "label_zh": "科技", "color": "#4fa3e0",
        "unit": "workers", "industries": ["professional", "information"],
        "description": "Employed people in professional, scientific & technical services and in information media & "
        f"telecommunications, counted where they live ({CENSUS}).",
        "description_zh": "從事專業、科學及技術服務業與資訊媒體及電信業的就業人口，以居住地計（2021 年人口普查 G54）。",
    },
    {
        "key": "culture", "icon": "y-culture", "emoji": "🎭", "label": "Culture", "label_zh": "文化", "color": "#b07ce0",
        "unit": "workers", "industries": ["arts"],
        "description": f"Employed people in arts & recreation services, counted where they live ({CENSUS}).",
        "description_zh": "從事藝術及休閒服務業的就業人口，以居住地計（2021 年人口普查 G54）。",
    },
]

# G17C weekly personal income brackets (persons 15+) → midpoint AUD per week. The open top bracket uses 1.5× its floor.
INCOME_BRACKETS = [
    ("G17.P_Neg_Nil_income_Tot", 0), ("G17.P_1_149_Tot", 75), ("G17.P_150_299_Tot", 225), ("G17.P_300_399_Tot", 350),
    ("G17.P_400_499_Tot", 450), ("G17.P_500_649_Tot", 575), ("G17.P_650_799_Tot", 725), ("G17.P_800_999_Tot", 900),
    ("G17.P_1000_1249_Tot", 1125), ("G17.P_1250_1499_Tot", 1375), ("G17.P_1500_1749_Tot", 1625), ("G17.P_1750_1999_Tot", 1875),
    ("G17.P_2000_2999_Tot", 2500), ("G17.P_3000_3499_Tot", 3250), ("G17.P_3500_more_Tot", 5250),
]


def total_income(rec: dict) -> float | None:
    """Estimated total annual personal income (AUD) from the G17 bracket counts (bracket midpoints × 52 weeks)."""
    acc, seen = 0.0, False
    for col, mid in INCOME_BRACKETS:
        v = rec.get(col)
        if v is None:
            continue
        seen = True
        acc += v * mid * 52
    return acc if seen else None


def industries(rec: dict) -> dict[str, int | None]:
    return {k: (None if rec.get(col) is None else int(rec[col])) for k, (col, *_r) in INDUSTRY_COLS.items()}


def economy(rec: dict, gdp: float | None = None, gdp_year: int | None = None) -> dict:
    """Yields + economic profile for one Census geography record (any GCP geography), plus Gold (AUD)."""
    jobs = industries(rec)
    yields = {}
    for y in YIELDS:
        if y["key"] == "gold":
            yields["gold"] = None if gdp is None else round(gdp)
        else:
            vals = [jobs[k] for k in y["industries"]]
            yields[y["key"]] = None if any(v is None for v in vals) else sum(vals)
    lf = rec.get("G43.lfs_Tot_LF_P")
    unemployed = rec.get("G43.lfs_Unmplyed_lookng_for_wrk_P")
    weekly_hh = rec.get("G02.Median_tot_hhd_inc_weekly")
    rent_w = rec.get("G02.Median_rent_weekly")
    income = weekly_hh * 52 if weekly_hh else None
    owned = (rec.get("G37.O_OR_Total") or 0) + (rec.get("G37.O_MTG_Total") or 0)
    dwellings = rec.get("G37.Total_Total")
    return {
        "population": rec.get("G01.Tot_P_P"),
        "yields": yields,
        "jobs": jobs,
        "employed": rec.get("G54.P_Tot_Tot") if rec.get("G54.P_Tot_Tot") is not None else None,
        "median_income": income,                          # median household income, AUD per year
        "median_rent": round(rent_w * 52 / 12) if rent_w else None,   # AUD per month (weekly × 52 / 12)
        "home_value": None,                               # the Census does not ask dwelling values
        "median_mortgage": rec.get("G02.Median_mortgage_repay_monthly"),
        "median_age": rec.get("G02.Median_age_persons"),
        "homeownership": round(owned / dwellings, 4) if dwellings else None,
        "unemployment": round(unemployed / lf, 4) if lf and unemployed is not None else None,
        "rent_burden": round(rent_w * 52 / income, 4) if rent_w and income else None,
        "gdp": None if gdp is None else round(gdp),
        "gdp_year": gdp_year,
        "gdp_by_industry": None,
        "gdp_undisclosed": None,
        "gdp_estimated": None,
    }
