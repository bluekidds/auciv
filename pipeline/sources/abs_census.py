"""ABS 2021 Census of Population and Housing: General Community Profile (GCP) DataPacks.

The Australian counterpart of the American Community Survey in the original project. One DataPack per geography
(Australia, states and territories, SA4 regions, Significant Urban Areas); each is a zip of CSV tables keyed by the
region code. Only person totals ("P" / "_P" columns) of the tables the map uses are kept.
"""

from __future__ import annotations

import csv
import io
import re
import zipfile

from ..core.source import Source, SourceInfo

URL = "https://www.abs.gov.au/census/find-census-data/datapacks/download/2021_GCP_{geo}_for_AUS_short-header.zip"
GEOS = {"AUS": "AUS_CODE_2021", "STE": "STE_CODE_2021", "SA4": "SA4_CODE_2021", "SA2": "SA2_CODE_2021", "SUA": "SUA_CODE_2021"}

# table → which columns to keep ("all", "P" = persons columns, or a predicate)
TABLES = {
    "G01": "P",       # population, age groups, Indigenous, birthplace, language
    "G02": "all",     # medians: age, personal/household income, rent, mortgage
    "G04A": "P",      # single-year age (persons), first half
    "G04B": "P",
    "G09H": "P",      # country of birth, persons totals (the last part holds the P_*_Tot columns) ...
    "G09G": "P",      # ... continued
    "G09F": "P",
    "G17B": "P",      # total personal income brackets (persons), lower brackets ...
    "G17C": "P",      # ... upper brackets
    "G37": "all",     # tenure by dwelling structure
    "G43": "P",       # labour force, qualifications, migration
    "G49B": "P",      # highest non-school qualification by age (persons)
    "G54C": "P",      # industry of employment (ANZSIC divisions), persons
    "G54D": "P",
    "G60B": "P",      # occupation (ANZSCO major groups), persons
    "G62": "P",       # method of travel to work
}


def keep(table: str, col: str) -> bool:
    rule = TABLES[table]
    if rule == "all":
        return True
    return col.startswith("P") or col.endswith("_P")


def num(v: str):
    v = (v or "").strip()
    if v in ("", "..", "np"):
        return None
    try:
        f = float(v)
    except ValueError:
        return None
    return int(f) if f.is_integer() else f


class AbsCensus(Source):
    info = SourceInfo(
        id="abs_census",
        title="2021 Census General Community Profile DataPacks",
        publisher="Australian Bureau of Statistics",
        homepage="https://www.abs.gov.au/census/find-census-data/datapacks",
        license="CC BY 4.0",
        description="Census of Population and Housing, 9 August 2021, place of usual residence, for Australia, the "
        "states and territories, SA4 regions and Significant Urban Areas: population and age, income, rent, tenure, "
        "labour force, qualifications, industry and occupation of employment, country of birth and travel to work.",
        used_for=["Population", "Workers by industry (yields)", "Income, rent, home ownership", "Citizens", "Lenses"],
    )

    def fetch(self, force=False):
        for geo in GEOS:
            self.download(URL.format(geo=geo), f"2021_GCP_{geo}_for_AUS_short-header.zip", force=force, expect_binary=True)

    def process(self):
        out = {}
        for geo, key in GEOS.items():
            rel = f"2021_GCP_{geo}_for_AUS_short-header.zip"
            rows: dict[str, dict] = {}
            with zipfile.ZipFile(self.raw_dir / rel) as z:
                names = z.namelist()
                for table in TABLES:
                    group = re.match(r"G\d+", table).group()  # columns are stored as "G54.P_Tot_Tot"
                    pat = re.compile(rf"2021Census_{table}_[A-Z]+_{geo}\.csv$")
                    name = next((n for n in names if pat.search(n)), None)
                    if name is None:
                        print(f"    {geo}: no {table}")
                        continue
                    with z.open(name) as f:
                        rd = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
                        for r in rd:
                            code = r[key].strip()
                            d = rows.setdefault(code, {})
                            for col, v in r.items():
                                if col != key and keep(table, col):
                                    d[f"{group}.{col}"] = num(v)
            out[geo] = rows
            print(f"    {geo}: {len(rows)} areas, {len(next(iter(rows.values())))} columns")
        return {
            "vintage": "2021 Census (9 August 2021), General Community Profile",
            "_files": [f"2021_GCP_{g}_for_AUS_short-header.zip" for g in GEOS],
            "year": 2021,
            **out,
        }
