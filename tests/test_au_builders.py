"""AU geometry, land cover, census yields, region metrics, lens domains."""

import unittest

from pipeline.build import au, lenses, yields
from pipeline.core.geo import Albers, MapProjection, Shape
from pipeline.sources import land_cover

CITIES = {  # lon, lat
    "Sydney": (151.21, -33.87), "Melbourne": (144.96, -37.81), "Brisbane": (153.03, -27.47),
    "Perth": (115.86, -31.95), "Adelaide": (138.60, -34.93), "Darwin": (130.85, -12.46), "Hobart": (147.33, -42.88),
}


class GeoTest(unittest.TestCase):
    def test_albers_round_trip(self):
        a = Albers()
        for name, (lon, lat) in CITIES.items():
            lo, la = a.inverse(*a(lon, lat))
            self.assertAlmostEqual(lon, lo, places=6, msg=name)
            self.assertAlmostEqual(lat, la, places=6, msg=name)

    def test_map_projection_round_trip_and_north_up(self):
        p = MapProjection(min_x=-2500.0, max_y=1000.0, margin=50.0)
        for name, (lon, lat) in CITIES.items():
            lo, la = p.inverse(*p(lon, lat))
            self.assertAlmostEqual(lon, lo, places=6, msg=name)
            self.assertAlmostEqual(lat, la, places=6, msg=name)
        x_darwin, y_darwin = p(*CITIES["Darwin"])
        x_hobart, y_hobart = p(*CITIES["Hobart"])
        self.assertLess(y_darwin, y_hobart)  # north is up (y grows downward)
        self.assertLess(p(*CITIES["Perth"])[0], p(*CITIES["Sydney"])[0])  # west is left
        self.assertLess(p(*CITIES["Sydney"])[1], p(*CITIES["Melbourne"])[1])


class LandCoverTest(unittest.TestCase):
    def test_classify(self):
        c = land_cover
        self.assertEqual(c.classify(2000, -17), c.WET_FOREST)
        self.assertEqual(c.classify(900, -17), c.GRASS)      # tropical savanna
        self.assertEqual(c.classify(900, -35), c.WOODLAND)
        self.assertEqual(c.classify(600, -35), c.PASTURE)
        self.assertEqual(c.classify(400, -33), c.CROP)
        self.assertEqual(c.classify(250, -28), c.SHRUB)
        self.assertEqual(c.classify(100, -25), c.BARREN)


class YieldsTest(unittest.TestCase):
    REC = {
        "G01.Tot_P_P": 1000, "G54.P_Tot_Tot": 500, "G54.P_Agri_for_fish_Tot": 20,
        "G17.P_1000_1249_Tot": 10, "G17.P_3500_more_Tot": 2,
        "G02.Median_tot_hhd_inc_weekly": 2000, "G02.Median_rent_weekly": 500,
        "G43.lfs_Tot_LF_P": 400, "G43.lfs_Unmplyed_lookng_for_wrk_P": 20,
        "G37.O_OR_Total": 30, "G37.O_MTG_Total": 30, "G37.Total_Total": 100,
    }

    def test_total_income(self):
        self.assertEqual(yields.total_income(self.REC), (10 * 1125 + 2 * 5250) * 52)
        self.assertIsNone(yields.total_income({}))

    def test_economy(self):
        e = yields.economy(self.REC, gdp=1.5e9, gdp_year=2026)
        self.assertEqual(e["population"], 1000)
        self.assertEqual(e["median_income"], 104000)
        self.assertEqual(e["median_rent"], round(500 * 52 / 12))
        self.assertEqual(e["unemployment"], 0.05)
        self.assertEqual(e["homeownership"], 0.6)
        self.assertEqual(e["yields"]["gold"], 1500000000)
        self.assertEqual(e["gdp_year"], 2026)
        self.assertEqual(set(e["yields"]), {"food", "production", "gold", "science", "culture"})
        self.assertIsNone(e["yields"]["production"])  # missing industry counts -> unknown, not zero
        self.assertIsNone(yields.economy(self.REC)["yields"]["gold"])


class AuTest(unittest.TestCase):
    def test_region_values(self):
        v = au.region_values(YieldsTest.REC)
        self.assertEqual(v["income"], 104000)
        self.assertEqual(v["unemployment"], 0.05)
        self.assertEqual(v["homeownership"], 0.6)
        self.assertEqual(set(v), set(au.METRICS))
        self.assertIsNone(v["bachelors"])
        self.assertTrue(all(x is None for x in au.region_values({}).values()))

    def test_interior_point(self):
        sq = Shape([[(0, 0), (10, 0), (10, 10), (0, 10)]])
        x, y = au.interior_point(sq)
        self.assertEqual((round(x, 6), round(y, 6)), (5.0, 5.0))
        # C shape whose centroid lies in the notch: the point must still be inside the shape.
        c = Shape([[(0, 0), (10, 0), (10, 2), (2, 2), (2, 8), (10, 8), (10, 10), (0, 10)]])
        self.assertTrue(c.contains(*au.interior_point(c)))

    def test_percentile_domain(self):
        self.assertIsNone(lenses.percentile_domain([None, None], False))
        lo, hi = lenses.percentile_domain(list(range(1, 101)) + [None, 10**6], False)
        self.assertLessEqual(lo, 3)
        self.assertLess(hi, 10**5)  # the outlier is clipped by the 98th percentile
        self.assertIsNone(lenses.percentile_domain([0, -1], True))
        lo, hi = lenses.percentile_domain([1, 10, 100, 1000], True)
        self.assertGreater(lo, 0)
        self.assertGreater(hi, lo)


if __name__ == "__main__":
    unittest.main()
