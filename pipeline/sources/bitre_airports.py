"""BITRE airport traffic data: annual passengers by airport (year ended June)."""

import csv

from ..core.source import Source, SourceInfo

URL = ("https://data.gov.au/data/dataset/cc5d888f-5850-47f3-815d-08289b22f5a8/resource/"
       "b90f4957-1fc7-405e-92ba-8183e7395089/download/yej_pax_web.csv")
FILE = "yej_pax_web.csv"


def parse_pax(lines) -> dict:
    """{AIRPORT NAME UPPER: {year: {"total", "out", "dom", "int"}}} from the BITRE CSV rows (TOTAL rows skipped)."""
    out: dict[str, dict] = {}
    for r in csv.DictReader(lines):
        name = (r.get("AIRPORT") or "").strip().upper()
        if not name or name.startswith("TOTAL"):
            continue
        try:
            year = int(r["Year_Ended_June"])
            total = int(r["Pax_Total"])
        except (KeyError, TypeError, ValueError):
            continue
        out.setdefault(name, {})[str(year)] = {
            "total": total,
            "out": int(r["Pax_Out"]) if (r.get("Pax_Out") or "").isdigit() else None,
            "dom": int(r["Dom_Pax_Total"]) if (r.get("Dom_Pax_Total") or "").isdigit() else None,
            "int": int(r["Int_Pax_Total"]) if (r.get("Int_Pax_Total") or "").isdigit() else None,
        }
    return out


class BitreAirports(Source):
    info = SourceInfo(
        id="bitre_airports",
        title="Airport traffic data (annual passengers)",
        publisher="Bureau of Infrastructure and Transport Research Economics (BITRE)",
        homepage="https://data.gov.au/data/dataset/airport-traffic-data",
        license="CC BY 3.0 AU",
        description="Passengers (domestic, international, total) at Australian airports for years ended June, "
        "1986 onwards. Joined to airport positions by name.",
        used_for=["Airport passenger numbers"],
    )

    def fetch(self, force=False):
        self.download(URL, FILE, force=force)

    def process(self):
        with open(self.raw_dir / FILE, newline="", encoding="utf-8-sig") as f:
            airports = parse_pax(f)
        years = sorted({y for a in airports.values() for y in a})
        return {"vintage": f"BITRE airport traffic, year ended June {years[-1]}" if years else "BITRE",
                "_files": [FILE], "latest_year": int(years[-1]) if years else None, "airports": airports}
