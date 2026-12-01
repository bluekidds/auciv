import json
import tempfile
import unittest
from pathlib import Path

from pipeline.build import citizens, districts
from pipeline.build.yields import INDUSTRY_COLS


def census_rec(scale=1, jobs=None):
    """A tiny census record: every column the two builders read."""
    rec = {}
    for g in citizens.GROUPS["workforce"]:
        for c in g["_cols"]:
            rec[c] = 100 * scale
    for a in range(80):
        rec[f"G04.Age_yr_{a}_P"] = 10 * scale
    for b in ("80_84", "85_89", "90_94", "95_99", "100_yr_over"):
        rec[f"G04.Age_yr_{b}_P"] = 5 * scale
    rec["G02.Median_age_persons"] = 38
    for a in ("25_34_yr", "35_44_yr", "45_54_yr", "55_64_yr", "65_74_yr", "75_84_yr", "85ov"):
        rec[f"G01.Age_{a}_P"] = 100 * scale
    for pre in ("Cert_Lev_Tot", "AdvDip_and_Dip", "BachDeg", "GradDip_and_GradCert"):
        rec[f"G49.P_{pre}_Total"] = 150 * scale
        rec[f"G49.P_{pre}_15_24"] = 50 * scale
    rec["G49.P_PGrad_Deg_Total"] = 100 * scale  # no 15-24 column in the census
    rec["G01.Birthplace_Australia_P"] = 600 * scale
    rec["G01.Birthplace_Elsewhere_P"] = 400 * scale
    for g in citizens.GROUPS["nativity"]:
        if isinstance(g["_cols"], list) and g["_cols"][0].startswith("G09"):
            for c in g["_cols"]:
                rec[c] = 20 * scale
    rec.update({"G62.Tot_P": 1000 * scale, "G62.Did_not_go_to_work_P": 100 * scale,
                "G62.Method_travel_to_work_ns_P": 50 * scale})
    for cols in citizens._COMMUTE.values():
        for c in cols:
            rec[c] = 10 * scale
    return rec


def jobs_rec(**by_industry):
    rec = {col: 0 for col, *_ in INDUSTRY_COLS.values()}
    for k, v in by_industry.items():
        rec[INDUSTRY_COLS[k][0]] = v
    rec[districts.TOTAL_COL] = sum(rec.values())
    return rec


class Citizens(unittest.TestCase):
    def test_largest_remainder_sums(self):
        r = citizens.largest_remainder({"a": 1, "b": 1, "c": 1}, 10)
        self.assertEqual(sum(r.values()), 10)
        self.assertEqual(citizens.largest_remainder({"a": 0, "b": 0}, 5), {"a": 0, "b": 0})

    def test_rows_and_figures(self):
        r = citizens.full_row(census_rec(), None)
        for name, gs in citizens.GROUPS.items():
            self.assertEqual(list(r[name]["counts"]), [g["key"] for g in gs], name)
        self.assertEqual(sum(r["workforce"]["figures"].values()), 20)
        self.assertEqual(sum(r["age"]["figures"].values()), 10)
        self.assertEqual(sum(r["commute"]["figures"].values()), 10)
        self.assertEqual(r["age"]["total"], 80 * 10 + 5 * 5 + 0)
        self.assertEqual(r["age"]["counts"]["child"], 180)
        self.assertEqual(r["age"]["median"], 38)

    def test_commute_total_excludes_non_workers(self):
        c = citizens.row(census_rec(), "commute")
        self.assertEqual(c["total"], 850)

    def test_nativity_and_education(self):
        n = citizens.row(census_rec(), "nativity")
        self.assertEqual(n["total"], 1000)
        self.assertEqual(n["foreign_born"], 0.4)
        e = citizens.row(census_rec(), "education")
        self.assertEqual(e["total"], 700)
        self.assertEqual(e["counts"]["bachelors"], 100)
        self.assertEqual(e["counts"]["graduate"], 100 + 100)  # PGrad all 25+ plus GradDip 150-50
        self.assertEqual(e["counts"]["less_than_hs"], 700 - 100 - 100 - 100 - 200)

    def test_missing_columns_make_a_null_row(self):
        rec = census_rec()
        del rec["G60.P_Tot_Managers"]
        r = citizens.full_row(rec, None)
        self.assertIsNone(r["workforce"])
        self.assertIsNotNone(r["age"])
        self.assertIsNone(citizens.full_row({}, None))

    def test_specialists(self):
        nat = citizens.full_row(census_rec(), None)
        rec = census_rec()
        rec["G60.P_Tot_Managers"] = 1000
        r = citizens.full_row(rec, nat)
        self.assertEqual(r["specialists"][0]["key"], "executive")
        self.assertGreaterEqual(r["specialists"][0]["ratio"], citizens.SPECIALIST_HIGH)

    def test_check_passes_and_catches_bad_figures(self):
        r = citizens.full_row(census_rec(), None)
        nat = dict(r)
        nat.pop("reliable")
        doc = {"version": 1, "vintage": "x", "year": 2021, "sources": ["abs_census"], "figures": citizens.FIGURES,
               "groups": {n: [{k: v for k, v in g.items() if k != "_cols"} for g in gs]
                          for n, gs in citizens.GROUPS.items()},
               "national": nat, "cities": {"1": r, "2": None}}
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "citizens.json").write_text(json.dumps(doc))
            self.assertEqual(citizens.check(Path(d))[0][0], "PASS")
            doc["cities"]["1"]["workforce"]["figures"]["clerk"] += 1
            (Path(d) / "citizens.json").write_text(json.dumps(doc))
            self.assertTrue(any(lv == "FAIL" for lv, _ in citizens.check(Path(d))))
        self.assertEqual(citizens.check(Path("/nonexistent"))[0][0], "NOTE")

    def test_every_label_has_chinese(self):
        for gs in citizens.GROUPS.values():
            for g in gs:
                self.assertTrue(g["label"] and g["label_zh"])
        self.assertEqual(set(citizens.ROW_LABELS), set(citizens.ROW_LABELS_ZH))


class Districts(unittest.TestCase):
    NAT = jobs_rec(agriculture=20, mining=20, manufacturing=60, finance=60, professional=100, education=100,
                   public_admin=60, retail=200, health=200, accommodation=80, transportation=60)

    def test_lq(self):
        self.assertAlmostEqual(districts.lq(10, 100, 5, 100), 2.0)
        self.assertIsNone(districts.lq(None, 100, 5, 100))
        self.assertEqual(districts.excess(20, 2.0), 10.0)
        self.assertEqual(districts.excess(20, 0.9), 0.0)

    def test_government_town(self):
        rec = jobs_rec(public_admin=3000, retail=5000, health=2000)
        out = districts.evaluate(rec, self.NAT)
        self.assertEqual(out[0]["id"], "government_plaza")
        self.assertEqual(out[0]["via"], "broad")
        self.assertFalse(out[0]["lower_bound"])
        b = districts.badge_for(districts.badge_district(out), capital=True)
        self.assertEqual((b["label"], b["label_zh"]), ("Capital city", "首都"))
        self.assertEqual(b["district"], "government_plaza")

    def test_small_districts_and_water(self):
        rec = jobs_rec(transportation=3000, retail=5000)
        self.assertIn("harbor", [d["id"] for d in districts.evaluate(rec, self.NAT, wet=True)])
        self.assertNotIn("harbor", [d["id"] for d in districts.evaluate(rec, self.NAT, wet=False)])
        tiny = jobs_rec(retail=70, health=70, education=10, mining=1)
        self.assertEqual(districts.evaluate(tiny, self.NAT), [])
        self.assertIsNone(districts.badge_for(None))

    def test_speciality_and_extreme_badge(self):
        rec = jobs_rec(education=2500, retail=4000, health=3500)
        out = districts.evaluate(rec, self.NAT)
        c = next(d for d in out if d["id"] == "campus")
        self.assertEqual(c["sub"], "education")
        b = districts.badge_for(c)
        self.assertEqual(b["label"], "College town")
        self.assertTrue(b["text_zh"])
        mining = jobs_rec(mining=4000, retail=4000, health=2000)
        out = districts.evaluate(mining, self.NAT)
        self.assertEqual(districts.badge_district(out)["id"], "industrial_zone")

    def test_top_and_cap(self):
        top = districts.top_industries(jobs_rec(mining=4000, retail=4000, health=2000), self.NAT)
        self.assertEqual(top[0]["naics"], "mining")
        self.assertIsNone(top[0]["avg_pay"])
        out = districts.evaluate(jobs_rec(**{k: 2000 for k in INDUSTRY_COLS}), jobs_rec(**{k: 10 for k in INDUSTRY_COLS}))
        self.assertLessEqual(len(out), districts.MAX_PER_CITY)

    def test_catalog_is_bilingual_and_consistent(self):
        self.assertEqual(len(set(districts.IDS)), len(districts.IDS))
        for d in districts.CATALOG:
            self.assertTrue(d["name_zh"] and d["description_zh"] and d["badge"]["label_zh"], d["id"])
            self.assertEqual(set(d["sub"]), set(d["sub_zh"]))
            for code in d["naics"]:
                self.assertIn(code, INDUSTRY_COLS)

    def test_check_flags_unknown_district(self):
        doc = {"version": 1, "vintage": "x", "year": 2021, "sources": ["abs_census"],
               "rule": {"text": "a", "text_zh": "b"}, "catalog": [dict(d) for d in districts.CATALOG],
               "industries": {k: {"title": v[1], "title_zh": v[2], "us_emp": 1} for k, v in INDUSTRY_COLS.items()},
               "national": {"emp": 1, "avg_pay": None}, "counties": {},
               "cities": {"1": {"emp": 5, "top": [], "badge": None, "districts": []}}}
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "districts.json"
            p.write_text(json.dumps(doc))
            self.assertEqual(districts.check(Path(d))[0][0], "PASS")
            doc["cities"]["1"]["districts"] = [{"id": "nope", "emp": 1}]
            p.write_text(json.dumps(doc))
            self.assertTrue(any(lv == "FAIL" for lv, _ in districts.check(Path(d))))


if __name__ == "__main__":
    unittest.main()
