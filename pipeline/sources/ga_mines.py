"""Geoscience Australia Australian Operating Mines (eCat 147010, CC BY 4.0), read from the xlsx with zipfile + xml."""

import re
import zipfile
import xml.etree.ElementTree as ET

from ..core.source import Source, SourceInfo

URL = "https://d28rz98at9flks.cloudfront.net/147010/147010_00_0.xlsx"
FILE = "147010_00_0.xlsx"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
COLS = ["Name", "State", "Latitude", "Longitude", "Status", "Commodity Group"]


def _col(ref: str) -> int:
    letters = re.match(r"[A-Z]+", ref).group(0)
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n - 1


def read_sheet(z: zipfile.ZipFile, sheet: str) -> list[list]:
    """Rows of one worksheet as lists of str/None (shared strings resolved; numbers stay as text)."""
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        for si in root.findall("m:si", NS):
            shared.append("".join(t.text or "" for t in si.iter(f"{{{NS['m']}}}t")))
    root = ET.fromstring(z.read(sheet))
    rows = []
    for row in root.iter(f"{{{NS['m']}}}row"):
        cells: list = []
        for c in row.findall("m:c", NS):
            i = _col(c.get("r"))
            cells.extend([None] * (i + 1 - len(cells)))
            v = c.find("m:v", NS)
            if v is None or v.text is None:
                isel = c.find("m:is", NS)
                val = "".join(t.text or "" for t in isel.iter(f"{{{NS['m']}}}t")) if isel is not None else None
            elif c.get("t") == "s":
                val = shared[int(v.text)]
            else:
                val = v.text
            cells[i] = val
        rows.append(cells)
    return rows


def parse_mines(rows: list[list]) -> list[dict]:
    """Find the header row (Name, State, Latitude, ...) and keep the rows with a valid position."""
    out, idx = [], None
    for r in rows:
        if idx is None:
            if r and "Name" in r and "Latitude" in r and "Longitude" in r:
                idx = {name: r.index(name) for name in COLS if name in r}
            continue
        get = lambda k: (r[idx[k]] if k in idx and idx[k] < len(r) else None)
        try:
            lat, lon = float(get("Latitude")), float(get("Longitude"))
        except (TypeError, ValueError):
            continue
        name, status = get("Name"), (get("Status") or "").strip()
        if not name or not (-45 < lat < -9 and 112 < lon < 154):
            continue
        out.append({"name": name.strip(), "commodity": (get("Commodity Group") or "").strip(),
                    "state": (get("State") or "").strip() or None, "lon": round(lon, 5), "lat": round(lat, 5),
                    "status": status.capitalize() if status.lower() == "developing mine" else status})
    return out


class GaMines(Source):
    info = SourceInfo(
        id="ga_mines",
        title="Australian Operating Mines 2021",
        publisher="Geoscience Australia",
        homepage="https://ecat.ga.gov.au/geonetwork/srv/eng/catalog.search#/metadata/147010",
        license="CC BY 4.0",
        description="Operating, developing and care-and-maintenance mines (March 2022 edition) with commodity group "
        "and position. No production tonnage is published in this dataset.",
        used_for=["Mines on the resource layer"],
    )

    def fetch(self, force=False):
        self.download(URL, FILE, force=force, expect_binary=True)

    def process(self):
        with zipfile.ZipFile(self.raw_dir / FILE) as z:
            best = []
            for sheet in sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet")):
                mines = parse_mines(read_sheet(z, sheet))
                if len(mines) > len(best):
                    best = mines
        return {"vintage": "GA Australian Operating Mines 2021 (March 2022)", "_files": [FILE], "items": best}
