"""Wonders of Australia: UNESCO World Heritage properties, universities and a few landmarks (Wikipedia + MediaWiki API).

Text comes from the English Wikipedia wikitext (index.php?action=raw); coordinates from the MediaWiki API
(action=query&prop=coordinates, up to 40 titles per request). Requests are few, cached, and spaced at least a second apart.
"""

import json
import re
import time
import urllib.error
import urllib.parse

from ..core import fetch
from ..core.source import Source, SourceInfo

API = "https://en.wikipedia.org/w/api.php"
RAW = "https://en.wikipedia.org/w/index.php?title={title}&action=raw"
WHS_PAGE = "List_of_World_Heritage_Sites_in_Australia"
UNI_PAGE = "List_of_universities_in_Australia"
BATCH = 40
PAUSE = 1.2  # seconds between uncached requests

STATE_NAMES = {
    "New South Wales": "NSW", "Victoria": "VIC", "Queensland": "QLD", "South Australia": "SA",
    "Western Australia": "WA", "Tasmania": "TAS", "Northern Territory": "NT", "Australian Capital Territory": "ACT",
}
# Properties that are not on the mainland or Tasmania (the map holds only those).
OFFSHORE = ("Lord Howe", "Macquarie Island", "Heard Island", "Heard and McDonald")

WHS_ZH = {
    "Kakadu": "卡卡杜國家公園", "Great Barrier Reef": "大堡礁", "Willandra": "威蘭德拉湖區",
    "Tasmanian Wilderness": "塔斯馬尼亞荒原", "Gondwana": "澳洲岡瓦納雨林", "Kata Tju": "烏魯魯-卡塔曲塔國家公園",
    "Wet Tropics": "昆士蘭濕熱帶地區", "Shark Bay": "鯊魚灣", "K'gari": "凱加里島（弗雷澤島）",
    "Fraser Island": "凱加里島（弗雷澤島）", "Fossil Mammal": "澳洲哺乳動物化石遺址", "Blue Mountains": "大藍山地區",
    "Purnululu": "普努魯魯國家公園", "Royal Exhibition": "皇家展覽館與卡爾頓花園", "Opera House": "雪梨歌劇院",
    "Convict": "澳洲囚犯遺址", "Ningaloo": "寧格羅海岸", "Budj Bim": "布吉比姆文化景觀",
    "Murujuga": "穆魯朱加文化景觀", "Cape York": "約克角半島文化景觀", "Cornish": "澳洲康沃爾礦業遺址（伯拉與蒙塔）",
    "Goldfields": "維多利亞金礦區",
}
UNI_ZH = {
    "University of Adelaide": "阿得雷德大學", "Australian National University": "澳洲國立大學",
    "University of Melbourne": "墨爾本大學", "Monash University": "莫納許大學",
    "University of New South Wales": "新南威爾斯大學", "University of Queensland": "昆士蘭大學",
    "University of Sydney": "雪梨大學", "University of Western Australia": "西澳大學",
    "University of Technology Sydney": "雪梨科技大學", "RMIT University": "皇家墨爾本理工大學",
    "Macquarie University": "麥覺理大學", "Curtin University": "科廷大學",
    "Queensland University of Technology": "昆士蘭科技大學", "Deakin University": "迪肯大學",
    "University of Newcastle, Australia": "紐卡索大學", "University of Wollongong": "臥龍崗大學",
    "Griffith University": "格里菲斯大學", "James Cook University": "詹姆斯庫克大學",
    "La Trobe University": "拉籌伯大學", "Swinburne University of Technology": "斯威本科技大學",
    "University of Tasmania": "塔斯馬尼亞大學", "Flinders University": "弗林德斯大學",
    "University of South Australia": "南澳大學", "Western Sydney University": "西雪梨大學",
    "Charles Darwin University": "查爾斯達爾文大學", "Murdoch University": "莫道克大學",
    "Bond University": "邦德大學", "Edith Cowan University": "伊迪斯科文大學",
    "University of Canberra": "坎培拉大學", "Victoria University (Australia)": "維多利亞大學",
    "Southern Cross University": "南十字星大學", "University of New England (Australia)": "新英格蘭大學",
    "University of Southern Queensland": "南昆士蘭大學", "Central Queensland University": "中央昆士蘭大學",
    "Charles Sturt University": "查爾斯史都華大學", "Federation University Australia": "聯邦大學",
    "University of the Sunshine Coast": "陽光海岸大學", "Australian Catholic University": "澳洲天主教大學",
    "University of Notre Dame Australia": "澳洲聖母大學",
}
# Hand-picked landmarks: Wikipedia title → (display name, Traditional Chinese name, one line).
LANDMARKS = {
    "Sydney Harbour Bridge": ("Sydney Harbour Bridge", "雪梨海港大橋", "Steel arch bridge opened in 1932."),
    "Parliament House, Canberra": ("Parliament House, Canberra", "坎培拉國會大廈", "Seat of the Australian Parliament."),
    "Twelve Apostles, Victoria": ("Twelve Apostles", "十二使徒岩", "Limestone stacks on the Great Ocean Road."),
    "Wave Rock": ("Wave Rock", "波浪岩", "A 15 m high granite wave-shaped rock at Hyden, Western Australia."),
    "Super Pit": ("Super Pit, Kalgoorlie", "卡爾古利超級礦坑", "Australia's largest open-cut gold mine."),
    "Melbourne Cricket Ground": ("Melbourne Cricket Ground", "墨爾本板球場", "The MCG, home of Australian rules football and cricket."),
    "Karlu Karlu / Devils Marbles Conservation Reserve": ("Karlu Karlu (Devils Marbles)", "魔鬼彈珠（卡魯卡魯）", "Granite boulders in the Northern Territory."),
    "Snowy Mountains Scheme": ("Snowy Mountains Scheme", "雪山水電計畫", "Hydro-electric and irrigation scheme built 1949-1974."),
    "Australian War Memorial": ("Australian War Memorial", "澳洲戰爭紀念館", "National war memorial and museum in Canberra."),
    "Pinnacles Desert": ("The Pinnacles", "尖峰石陣", "Limestone pillars in Nambung National Park."),
}
# Used only when Wikipedia has no coordinates for the article (lon, lat).
FALLBACK_COORDS = {
    "Gondwana Rainforests": (153.0, -28.4),               # Border Ranges / Lamington, the property's heart
    "Riversleigh World Heritage Area": (138.72, -19.05),  # Riversleigh fossil field (Naracoorte is the other half)
    "Twelve Apostles, Victoria": (143.1, -38.66),
    "Australian Convict Sites": (147.85, -43.14),         # Port Arthur, Tasmania (11 sites in 5 states; one pin)
}
# Wikipedia's title redirects to the wrong place or a coarse one: use these instead.
OVERRIDE_COORDS = {
    "Super Pit": (121.5, -30.78),  # the article "Super Pit" resolves to a Texas page via redirect
}


# ------------------------------------------------------------------ wikitext parsing


def strip_markup(text: str) -> str:
    text = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", text, flags=re.S)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"\{\{[^{}]*\}\}", "", text)
    text = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", text)
    return re.sub(r"\s+", " ", text).strip()


def links(text: str) -> list[tuple[str, str]]:
    """[(target, shown)] of the wikilinks in a piece of wikitext (File: links skipped)."""
    out = []
    for m in re.finditer(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]", text):
        if re.match(r"(File|Image):", m.group(1), re.I):
            continue
        out.append((m.group(1).strip(), (m.group(2) or m.group(1)).strip()))
    return out


def table_rows(wikitext: str) -> list[list[str]]:
    """Cells of each data row of the first wikitable (header rows with `!` in a row of their own are skipped)."""
    start = wikitext.find("{|")
    end = wikitext.find("\n|}", start)
    body = wikitext[start:end if end > 0 else None]
    rows = []
    for chunk in re.split(r"\n\|-[^\n]*", body)[1:]:
        cells = []
        for line in chunk.split("\n"):
            if line.startswith("! scope=\"row\"") or line.startswith("!scope=\"row\""):
                cells.append(line.split("|", 1)[1] if "|" in line else line[1:])
            elif line.startswith("|") and not line.startswith("|}"):
                cells.append(line[1:])
            elif line.startswith("!"):
                continue
            elif cells:
                cells[-1] += "\n" + line
        if cells:
            rows.append(cells)
    return rows


def _cell_value(cell: str) -> str:
    """The content of a table cell after its attribute part (`align="center" |text`)."""
    m = re.match(r'^\s*(?:[a-zA-Z-]+="[^"]*"\s*)+\|(?!\|)(.*)$', cell, re.S)
    return (m.group(1) if m else cell).strip()


def parse_whs(wikitext: str) -> list[dict]:
    out = []
    for cells in table_rows(wikitext):
        if len(cells) < 5:
            continue
        name_links = links(cells[0])
        if not name_links:
            continue
        name = strip_markup(cells[0])
        if any(k in name for k in OFFSHORE):
            continue
        states = [STATE_NAMES.get(t, STATE_NAMES.get(t.split(" (")[0])) for t, _ in links(cells[2])
                  if t in STATE_NAMES or t.split(" (")[0] in STATE_NAMES]
        year = re.search(r"\b(19|20)\d\d\b", cells[3])
        crit = strip_markup(cells[4])
        kind = "mixed" if "(mixed)" in crit else "natural" if "(natural)" in crit else "cultural" if "(cultural)" in crit else None
        ref = re.match(r"(\d+)", crit)
        out.append({"name": name, "title": name_links[0][0], "states": states, "year": int(year.group(0)) if year else None,
                    "unesco_id": int(ref.group(1)) if ref else None, "type": kind,
                    "name_zh": next((zh for key, zh in WHS_ZH.items() if key in name), None)})
    return out


def parse_rank(text: str):
    """First number of a rank cell ('82=', '401–500' → 401, 'N/A' → None)."""
    t = strip_markup(text)
    m = re.search(r"\d+", t.replace(",", ""))
    return int(m.group(0)) if m else None


def parse_universities(wikitext: str) -> list[dict]:
    out = []
    for cells in table_rows(wikitext):
        if len(cells) < 9:
            continue
        ln = links(_cell_value(cells[0]))
        if not ln:
            continue
        title, shown = ln[0]
        state_links = [t for t, _ in links(cells[3])]
        state = next((STATE_NAMES[t.split(" (")[0]] for t in state_links if t.split(" (")[0] in STATE_NAMES), None)
        out.append({"title": title, "name": strip_markup(shown).removeprefix("The ").strip() or title,
                    "state": state, "type": strip_markup(_cell_value(cells[1])),
                    "times": parse_rank(_cell_value(cells[6])), "arwu": parse_rank(_cell_value(cells[7])),
                    "qs": parse_rank(_cell_value(cells[8])), "name_zh": UNI_ZH.get(title.removeprefix("The "))})
    return out


def parse_coordinates(doc: dict) -> dict[str, tuple[float, float]]:
    """{requested title: (lon, lat)} from one action=query&prop=coordinates response (normalized/redirects followed)."""
    q = doc.get("query") or {}
    alias = {}
    for key in ("normalized", "redirects"):
        for r in q.get(key) or []:
            alias[r["from"]] = r["to"]
    got = {}
    for p in q.get("pages") or []:
        c = (p.get("coordinates") or [None])[0]
        if c and "lat" in c and "lon" in c:
            got[p["title"]] = (round(c["lon"], 5), round(c["lat"], 5))
    out = {}
    for src in set(alias) | set(got):
        end, seen = src, 0
        while end in alias and seen < 5:
            end, seen = alias[end], seen + 1
        if end in got:
            out[src] = got[end]
    return out


class WondersAu(Source):
    info = SourceInfo(
        id="wonders_au",
        title="World Heritage properties, universities and landmarks of Australia",
        publisher="Wikipedia (English), the free encyclopedia",
        homepage="https://en.wikipedia.org/wiki/List_of_World_Heritage_Sites_in_Australia",
        license="CC BY-SA 4.0",
        description="UNESCO World Heritage properties (list article), universities with their world-ranking positions "
        "(list article) and a few hand-picked landmarks; positions from the articles' coordinates (MediaWiki API). "
        "Rankings (THE, ARWU, QS) are those printed in the Wikipedia table, not read from the rankers.",
        used_for=["World Heritage wonders", "University wonders", "Landmark wonders"],
    )

    def _raw(self, page):
        return f"{page}.wikitext"

    def _coords_files(self, titles):
        return [(f"coords_{i // BATCH}.json", titles[i:i + BATCH]) for i in range(0, len(titles), BATCH)]

    def _titles(self):
        whs = parse_whs((self.raw_dir / self._raw(WHS_PAGE)).read_text(encoding="utf-8"))
        unis = parse_universities((self.raw_dir / self._raw(UNI_PAGE)).read_text(encoding="utf-8"))
        titles = [w["title"] for w in whs] + [u["title"] for u in unis] + list(LANDMARKS)
        return whs, unis, list(dict.fromkeys(titles))

    def _polite(self, url, rel, force):
        """download(), waiting out Wikimedia's rate limit (HTTP 429, honouring Retry-After) a few times."""
        for attempt in range(5):
            try:
                return self.download(url, rel, force=force)
            except urllib.error.HTTPError as exc:
                if exc.code != 429 or attempt == 4:
                    raise
                wait = min(120, int(exc.headers.get("Retry-After") or 60)) + 2
                print(f"      rate limited; waiting {wait}s")
                time.sleep(wait)

    def fetch(self, force=False):
        for page in (WHS_PAGE, UNI_PAGE):
            dest = self.raw_dir / self._raw(page)
            fresh = not dest.exists()
            self.download(RAW.format(title=page), self._raw(page), force=force)
            if fresh or force:
                time.sleep(PAUSE)
        _, _, titles = self._titles()
        for rel, batch in self._coords_files(titles):
            fresh = not (self.raw_dir / rel).exists()
            url = (f"{API}?action=query&prop=coordinates&redirects=1&format=json&formatversion=2&colimit=max"
                   f"&titles={urllib.parse.quote('|'.join(batch))}")
            self._polite(url, rel, force)
            if fresh or force:
                time.sleep(PAUSE)

    def process(self):
        whs, unis, titles = self._titles()
        coords: dict[str, tuple[float, float]] = {}
        files = [self._raw(WHS_PAGE), self._raw(UNI_PAGE)]
        for rel, _ in self._coords_files(titles):
            coords.update(parse_coordinates(json.loads((self.raw_dir / rel).read_text(encoding="utf-8"))))
            files.append(rel)

        def at(title):
            return OVERRIDE_COORDS.get(title) or coords.get(title) or FALLBACK_COORDS.get(title)

        sites = []
        for w in whs:
            c = at(w["title"])
            if c:
                sites.append({**w, "lon": c[0], "lat": c[1]})
        universities = []
        for u in unis:
            c = at(u["title"])
            if c:
                universities.append({**u, "lon": c[0], "lat": c[1]})
        landmarks = []
        for title, (name, zh, line) in LANDMARKS.items():
            c = at(title)
            if c:
                landmarks.append({"title": title, "name": name, "name_zh": zh, "note": line, "lon": c[0], "lat": c[1]})
        print(f"    {len(sites)}/{len(whs)} World Heritage, {len(universities)}/{len(unis)} universities, "
              f"{len(landmarks)}/{len(LANDMARKS)} landmarks with coordinates")
        return {"vintage": "English Wikipedia list articles and article coordinates", "_files": files,
                "world_heritage": sites, "universities": universities, "landmarks": landmarks}
