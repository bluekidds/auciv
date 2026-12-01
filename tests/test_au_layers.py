"""Parsing helpers of the Australian map-layer sources and builders (inline fixtures, no network)."""

import unittest

from pipeline.build import infrastructure, resources, wonders
from pipeline.sources import bitre_airports, ga_mines, ga_power, wonders_au


def feat(name, fuel, gen, mw, state="New South Wales", status="Operational", lon=151.0, lat=-33.0, owner="Acme"):
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"NAME": name, "PRIMARYFUELTYPE": fuel, "GENERATIONTYPE": gen, "GENERATIONMW": mw,
                           "STATE": state, "OPERATIONALSTATUS": status, "OWNER": owner}}


class GaPowerTest(unittest.TestCase):
    def test_fuel_mapping(self):
        self.assertEqual(ga_power.fuel_of("Water", "Hydroelectric - Pumped Storage"), "pumped_storage")
        self.assertEqual(ga_power.fuel_of("Water", "Hydroelectric - Gravity"), "hydro")
        self.assertEqual(ga_power.fuel_of("Coal Seam Methane", None), "gas")
        self.assertEqual(ga_power.fuel_of("Distillate", None), "diesel")
        self.assertEqual(ga_power.fuel_of("Wind", "Wind Turbine"), "wind")

    def test_groups_by_name_and_state_and_skips_non_operational(self):
        rows = [feat("Eraring", "Coal", "Steam", 720), feat("Eraring", "Coal", "Steam", 720),
                feat("Eraring", "Distillate", None, 40), feat("Old", "Coal", "Steam", 500, status="Decommissioned"),
                feat("Eraring", "Coal", "Steam", 100, state="Victoria")]
        out = ga_power.group_stations(rows)
        self.assertEqual([s["name"] for s in out], ["Eraring", "Eraring"])
        nsw = next(s for s in out if s["state"] == "NSW")
        self.assertEqual((nsw["fuel"], nsw["mw"]), ("coal", 1480.0))
        self.assertEqual(nsw["fuels"], {"coal": 1440.0, "diesel": 40.0})
        self.assertEqual(nsw["owner"], "Acme")


class GaMinesTest(unittest.TestCase):
    ROWS = [[None], ["Australian Operating Mines 2021"], ["Name", "State", "Latitude", "Longitude", "Status", "Commodity Group"],
            ["A1", "VIC", "-37.5051", "146.1997", "Operating", "Precious metals - Au, Ag"],
            ["Abel", "NSW", "-32.818419", "151.621127", "Care and maintenance", "Coal"],
            ["Newmine", "WA", "-30.1", "121.0", "Developing Mine", "Lithium"],
            ["Total", None, None, None, None, "487"], ["Offshore", "WA", "10.0", "50.0", "Operating", "Coal"]]

    def test_parse(self):
        out = ga_mines.parse_mines(self.ROWS)
        self.assertEqual([m["name"] for m in out], ["A1", "Abel", "Newmine"])
        self.assertEqual(out[2]["status"], "Developing mine")
        self.assertEqual(out[0]["lon"], 146.1997)

    def test_column_letters(self):
        self.assertEqual([ga_mines._col(r) for r in ("A1", "B7", "Z3", "AA1")], [0, 1, 25, 26])


class BitreTest(unittest.TestCase):
    def test_parse_pax(self):
        lines = ["AIRPORT,Year_Ended_June,Rank,Dom_Pax_In,Dom_Pax_Out,Dom_Pax_Total,Int_Pax_In,Int_Pax_Out,Int_Pax_Total,Pax_In,Pax_Out,Pax_Total",
                 "TOTAL AUSTRALIA,2024,-,1,1,2,1,1,2,2,2,4",
                 "SYDNEY,2024,-,10,11,21,5,6,11,15,17,32",
                 "SYDNEY,2023,-,9,9,18,4,4,8,13,13,26"]
        out = bitre_airports.parse_pax(lines)
        self.assertEqual(list(out), ["SYDNEY"])
        self.assertEqual(out["SYDNEY"]["2024"], {"total": 32, "out": 17, "dom": 21, "int": 11})


WHS = '''{| class="wikitable"
! scope="col" | Site
! scope="col" | Image
|-
! scope="row" | [[Kakadu National Park]]
| [[File:K.jpg|150px]]
| [[Northern Territory]]
| 1981
| 147quater; i, vi (mixed)
| text
|-
! scope="row" | [[Lord Howe Island]] Group
| [[File:L.jpg]]
| [[New South Wales]]
| 1982
| 186; vii, x (natural)
| text
|-
! scope="row"| [[Sydney Opera House]]
| img
| [[New South Wales]]
| 2007
| 166; i (cultural)
| text
|}'''

UNIS = '''{| class="wikitable sortable"
! University
|-
| align="center" |[[University of Sydney|The University of Sydney]]
| align="center" bgcolor="88ff88" |Public
| <small>[[Sydney]]</small>
| <small>{{flagicon|AU-NSW}} [[New South Wales|NSW]]</small>
| 1850
| 1850
| align="center" |60
| align="center" |74
| align="center" |25=
| N/A
| N/A
|-
| align="center" |[[Monash University]]
| Public
| <small>[[Clayton]]</small>
| <small>{{flagicon|AU-VIC}} [[Victoria (Australia)|VIC]]</small>
| 1958
| 1958
| 54
| 101–150
| data-sort-value="100000" |N/A
| 1
| 1
|}'''


class WondersSourceTest(unittest.TestCase):
    def test_whs_skips_offshore_and_reads_type(self):
        out = wonders_au.parse_whs(WHS)
        self.assertEqual([w["title"] for w in out], ["Kakadu National Park", "Sydney Opera House"])
        k = out[0]
        self.assertEqual((k["states"], k["year"], k["unesco_id"], k["type"]), (["NT"], 1981, 147, "mixed"))
        self.assertEqual(k["name_zh"], "卡卡杜國家公園")

    def test_universities(self):
        out = wonders_au.parse_universities(UNIS)
        self.assertEqual([u["title"] for u in out], ["University of Sydney", "Monash University"])
        self.assertEqual((out[0]["name"], out[0]["state"], out[0]["times"], out[0]["arwu"], out[0]["qs"]),
                         ("University of Sydney", "NSW", 60, 74, 25))
        self.assertEqual((out[1]["state"], out[1]["arwu"], out[1]["qs"]), ("VIC", 101, None))

    def test_coordinates_follow_redirects(self):
        doc = {"query": {"normalized": [{"from": "wave rock", "to": "Wave Rock"}],
                         "redirects": [{"from": "Karlu", "to": "Devils Marbles"}],
                         "pages": [{"title": "Wave Rock", "coordinates": [{"lat": -32.4, "lon": 118.9}]},
                                   {"title": "Devils Marbles", "coordinates": [{"lat": -20.5, "lon": 134.3}]},
                                   {"title": "Nowhere"}]}}
        out = wonders_au.parse_coordinates(doc)
        self.assertEqual(out["wave rock"], (118.9, -32.4))
        self.assertEqual(out["Karlu"], (134.3, -20.5))
        self.assertNotIn("Nowhere", out)


class BuilderHelpersTest(unittest.TestCase):
    def test_mine_type(self):
        self.assertEqual(resources.mine_type("Iron ore"), "iron")
        self.assertEqual(resources.mine_type("Precious metals - Au, Ag"), "gold")
        self.assertEqual(resources.mine_type("Base metals - Cu (Zn, Pb, Ag, Au)"), "copper")
        self.assertEqual(resources.mine_type("Base metals - Zn, Pb (Cu, Ag)"), "other_mineral")
        self.assertEqual(resources.mine_type("Graphite"), "other_mineral")

    def test_road_class_and_hubs(self):
        road = lambda t, sr: {"type": t, "scalerank": sr}
        self.assertEqual(infrastructure.road_class(road("Major Highway", 3)), 0)
        self.assertEqual(infrastructure.road_class(road("Major Highway", 6)), 1)
        self.assertEqual(infrastructure.road_class(road("Secondary Highway", 6)), 1)
        self.assertIsNone(infrastructure.road_class(road("Secondary Highway", 7)))
        self.assertIsNone(infrastructure.road_class(road("Track", 3)))
        self.assertEqual([infrastructure.hub_of(n) for n in (20_000_000, 5_000_000, 1_500_000, 10, None)],
                         ["L", "M", "S", "N", None])

    def test_summarize_counts_types_and_states(self):
        types = [t for t in resources.TYPES if t["id"] in ("gold", "wind")]
        items = [{"type": "gold", "state": "WA", "value": 2}, {"type": "gold", "state": "WA", "value": 1},
                 {"type": "wind", "state": "VIC", "value": 300}]
        s = resources.summarize(items, types)
        self.assertEqual(s["national"]["gold"], {"count": 2, "value": 3, "unit": "mines"})
        self.assertEqual(s["states"]["VIC"]["wind"]["value"], 300)

    def test_checks_report_missing_file_as_note(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            for mod in (resources, infrastructure, wonders):
                self.assertEqual(mod.check(tmp)[0][0], "NOTE")


if __name__ == "__main__":
    unittest.main()
