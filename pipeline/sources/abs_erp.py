"""ABS Estimated Resident Population (ERP), ASGS 2021, at 30 June each year from 2021.

Australia, states/territories and SA4 regions come from the ABS Data API (dataflow ABS_ANNUAL_ERP_ASGS2021, SDMX CSV).
Significant Urban Areas are not in that flow; they come from the Regional population data cube (32180DS0004, Table 2).
The xlsx is read with zipfile + ElementTree (no third-party packages).
"""

from __future__ import annotations

import csv
import io
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from urllib.parse import urljoin

from ..core.source import Source, SourceInfo

API = "https://data.api.abs.gov.au/rest/data/ABS,ABS_ANNUAL_ERP_ASGS2021,1.2.0/ERP.{region}..A?startPeriod={start}"
CSV_HEADERS = {"Accept": "application/vnd.sdmx.data+csv"}
BASE_YEAR = 2021
RP_PAGE = "https://www.abs.gov.au/statistics/people/population/regional-population/latest-release"
RP_FALLBACK = "https://www.abs.gov.au/statistics/people/population/regional-population/2024-25/32180DS0004_2001-25.xlsx"
STATES = [str(i) for i in range(1, 9)]

_NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
_RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


# ---------------------------------------------------------------- parsing helpers (no network)

def parse_api_csv(text: str) -> dict[str, dict[str, int]]:
    """SDMX CSV -> {region code: {year: population}}. Non-numeric codes (e.g. 'ZZZ') are dropped."""
    out: dict[str, dict[str, int]] = {}
    if text.strip().startswith("NoRecordsFound"):
        return out
    for r in csv.DictReader(io.StringIO(text)):
        code, year, val = r["ASGS_2021"].strip(), r["TIME_PERIOD"].strip()[:4], r["OBS_VALUE"].strip()
        if not (code.isdigit() or code == "AUS") or not val:
            continue
        out.setdefault(code, {})[year] = int(float(val))
    return out


def col_index(ref: str) -> int:
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group():
        n = n * 26 + ord(ch) - 64
    return n


def read_xlsx_sheet(path: Path, sheet_name: str) -> list[dict[int, object]]:
    """Rows of one sheet as {1-based column index: value}; numbers become float, text stays str."""
    with zipfile.ZipFile(path) as z:
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rid = next(s.get(_RNS) for s in wb.find("m:sheets", _NS) if s.get("name") == sheet_name)
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        target = next(r.get("Target") for r in rels if r.get("Id") == rid)
        target = target.lstrip("/")
        sheet_path = target if target.startswith("xl/") else "xl/" + target
        strings: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", _NS):
                strings.append("".join(t.text or "" for t in si.iter("{%s}t" % _NS["m"])))
        root = ET.fromstring(z.read(sheet_path))
    rows = []
    for row in root.find("m:sheetData", _NS):
        d: dict[int, object] = {}
        for c in row:
            t = c.get("t")
            if t == "inlineStr":
                v = "".join(x.text or "" for x in c.iter("{%s}t" % _NS["m"]))
            else:
                ve = c.find("m:v", _NS)
                if ve is None or ve.text is None:
                    continue
                if t == "s":
                    v = strings[int(ve.text)]
                elif t in ("str", "e", "b"):
                    v = ve.text
                else:
                    v = float(ve.text)
            d[col_index(c.get("r"))] = v
        rows.append(d)
    return rows


def parse_sua_rows(rows: list[dict[int, object]]) -> dict[str, dict[str, int]]:
    """Regional population 'Table 2' rows -> {SUA code: {year: ERP}} (all years in the header row)."""
    years: dict[int, str] = {}
    out: dict[str, dict[str, int]] = {}
    for r in rows:
        if not years:
            ys = {c: str(int(v)) for c, v in r.items() if c >= 3 and isinstance(v, (int, float)) and 1900 < v < 2200}
            ys = ys or {c: v.strip() for c, v in r.items() if c >= 3 and isinstance(v, str) and re.fullmatch(r"\d{4}", v.strip())}
            if len(ys) >= 3:
                years = ys
            continue
        code = r.get(1)
        if isinstance(code, float) and code.is_integer():
            code = str(int(code))
        if not isinstance(code, str) or not re.fullmatch(r"\d{4}", code.strip()):
            continue
        d = {y: int(round(r[c])) for c, y in years.items() if isinstance(r.get(c), (int, float))}
        if d:
            out[code.strip()] = d
    return out


def find_release_link(html: str, base: str, pattern: str) -> str | None:
    """First href in `html` whose target matches regex `pattern`, made absolute against `base`."""
    for m in re.finditer(r'href="([^"]+)"', html):
        if re.search(pattern, m.group(1)):
            return urljoin(base, m.group(1).replace("&amp;", "&"))
    return None


def restrict(d: dict[str, dict[str, int]], lo: int, hi: int) -> dict[str, dict[str, int]]:
    return {k: {y: v for y, v in sorted(s.items()) if lo <= int(y) <= hi} for k, s in sorted(d.items())}


# ---------------------------------------------------------------- source

class AbsErp(Source):
    info = SourceInfo(
        id="abs_erp",
        title="Estimated Resident Population (ASGS 2021)",
        publisher="Australian Bureau of Statistics",
        homepage="https://www.abs.gov.au/statistics/people/population/regional-population/latest-release",
        license="CC BY 4.0",
        description="Estimated resident population at 30 June each year from 2021 for Australia, the states and "
        "territories and SA4 regions (ABS Data API) and Significant Urban Areas (Regional population data cube).",
        used_for=["Population growth", "City growth"],
    )

    def _sua_rel(self) -> str:
        """Local name of the SUA workbook, downloading the current release if it can be found."""
        cached = sorted(p.name for p in self.raw_dir.glob("32180DS0004_*.xlsx")) if self.raw_dir.exists() else []
        if self.offline and cached:
            return cached[-1]
        url = RP_FALLBACK
        try:
            if not self.offline:
                page = self.download(RP_PAGE, "regional_population_release.html", force=True)
                found = find_release_link(page.read_text("utf-8", "replace"), RP_PAGE, r"32180DS0004[^\"]*\.xlsx$")
                if found:
                    url = found
                else:
                    print("    abs_erp: no 32180DS0004 link on release page; using the verified URL")
        except Exception as e:  # discovery is best effort
            print(f"    abs_erp: release page lookup failed ({e}); using the verified URL")
        rel = url.rsplit("/", 1)[1]
        self.download(url, rel, expect_binary=True)
        return rel

    def fetch(self, force=False):
        for region in ("AUS", "STE", "SA4", "SA2"):
            self.download(API.format(region=region, start=BASE_YEAR), f"erp_{region}.csv", force=force, headers=CSV_HEADERS)
        self._sua_rel()

    def process(self):
        parts = {}
        for region in ("AUS", "STE", "SA4", "SA2"):
            parts[region] = parse_api_csv((self.raw_dir / f"erp_{region}.csv").read_text("utf-8-sig"))
        aus = parts["AUS"]["AUS"]
        end = max(int(y) for y in aus)
        sua_rel = self._sua_rel()
        sua = parse_sua_rows(read_xlsx_sheet(self.raw_dir / sua_rel, "Table 2"))
        ste = {k: v for k, v in parts["STE"].items() if k in STATES}
        out = {
            "vintage": f"ABS ERP ASGS 2021, 30 June {BASE_YEAR}-{end}",
            "_files": ["erp_AUS.csv", "erp_STE.csv", "erp_SA4.csv", "erp_SA2.csv", sua_rel],
            "base_year": BASE_YEAR,
            "end_year": end,
            "AUS": {"AUS": restrict({"AUS": aus}, BASE_YEAR, end)["AUS"]},
            "STE": restrict(ste, BASE_YEAR, end),
            "SA4": restrict(parts["SA4"], BASE_YEAR, end),
            "SA2": restrict(parts["SA2"], BASE_YEAR, end),
            "SUA": restrict(sua, BASE_YEAR, end),
        }
        print(f"    ERP {BASE_YEAR}-{end}: {len(out['STE'])} states, {len(out['SA4'])} SA4, {len(out['SUA'])} SUA")
        return out
