"""ABS Gross State Product, current prices, latest financial year (State Accounts, table 5220001)."""

from __future__ import annotations

import datetime as dt
import re

from ..core.source import Source, SourceInfo
from .abs_erp import find_release_link, read_xlsx_sheet

PAGE = "https://www.abs.gov.au/statistics/economy/national-accounts/australian-national-accounts-state-accounts/latest-release"
FALLBACK = (
    "https://www.abs.gov.au/statistics/economy/national-accounts/australian-national-accounts-state-accounts/"
    "2025-26-financial-year/5220001_Annual_Gross_State_Product_All_States.xlsx"
)
FILE_RE = r"5220001_Annual_Gross_State_Product_All_States\.xlsx$"
STATE_NAMES = {
    "1": "New South Wales", "2": "Victoria", "3": "Queensland", "4": "South Australia",
    "5": "Western Australia", "6": "Tasmania", "7": "Northern Territory", "8": "Australian Capital Territory",
}
ALIASES = {"8": ("Australian Capital Territory", "ACT")}


def excel_date(serial: float) -> dt.date:
    return dt.date(1899, 12, 30) + dt.timedelta(days=int(serial))


def fy_label(end_year: int) -> str:
    return f"{end_year - 1}-{end_year % 100:02d}"


def parse_gsp(rows: list[dict[int, object]]) -> dict:
    """Data1 rows (row 1 = descriptions, col A = period) -> latest-year current-price values in $ million."""
    header = rows[0]

    def find(names: tuple[str, ...], measure: str) -> int:
        for c, text in header.items():
            if not isinstance(text, str) or c < 2:
                continue
            first = text.split(";")[0].strip()
            if (first in names and measure in text and "Current prices" in text
                    and "per capita" not in text.lower() and "Chain" not in text):
                return c
        raise ValueError(f"no current-prices column for {names}")

    cols = {}
    for code, name in STATE_NAMES.items():
        cols[code] = find(ALIASES.get(code, (name,)), "Gross state product")
    cols["AUS"] = find(("Australia",), "Gross domestic product")
    data = [r for r in rows if isinstance(r.get(1), float) and r[1] > 20000]
    best = None
    for r in data:
        if all(isinstance(r.get(c), float) for c in cols.values()):
            if best is None or r[1] > best[1]:
                best = r
    if best is None:
        raise ValueError("no complete data row")
    year = excel_date(best[1]).year
    m = {k: int(round(best[c] * 1_000_000)) for k, c in cols.items()}
    return {"year": year, "fy": fy_label(year), "states": {k: m[k] for k in STATE_NAMES}, "nation": m["AUS"]}


class AbsGsp(Source):
    info = SourceInfo(
        id="abs_gsp",
        title="Gross State Product (State Accounts)",
        publisher="Australian Bureau of Statistics",
        homepage="https://www.abs.gov.au/statistics/economy/national-accounts/australian-national-accounts-state-accounts/latest-release",
        license="CC BY 4.0",
        description="Annual Gross State Product at current prices for each state and territory, and national GDP, "
        "from the Australian National Accounts: State Accounts time series workbook (5220001).",
        used_for=["GDP"],
    )
    REL = "5220001_Annual_Gross_State_Product_All_States.xlsx"

    def fetch(self, force=False):
        url = FALLBACK
        if not self.offline or not (self.raw_dir / self.REL).exists():
            try:
                if not self.offline:
                    page = self.download(PAGE, "state_accounts_release.html", force=True)
                    found = find_release_link(page.read_text("utf-8", "replace"), PAGE, FILE_RE)
                    if found:
                        url = found
                    else:
                        print("    abs_gsp: no 5220001 link on release page; using the verified URL")
            except Exception as e:
                print(f"    abs_gsp: release page lookup failed ({e}); using the verified URL")
        self.download(url, self.REL, force=force, expect_binary=True)

    def process(self):
        res = parse_gsp(read_xlsx_sheet(self.raw_dir / self.REL, "Data1"))
        return {
            "vintage": f"ABS State Accounts {res['fy']}, current prices",
            "_files": [self.REL],
            **res,
        }
