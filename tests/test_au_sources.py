import unittest

from pipeline.sources import abs_erp, abs_gsp


class ErpParsing(unittest.TestCase):
    def test_api_csv(self):
        text = (
            "DATAFLOW,MEASURE,REGION_TYPE,ASGS_2021,FREQ,TIME_PERIOD,OBS_VALUE,UNIT_MEASURE,OBS_STATUS,OBS_COMMENT\n"
            "X,ERP,STE,2,A,2021,6547822,PSNS,,\n"
            "X,ERP,STE,2,A,2022,6615232,PSNS,,\n"
            "X,ERP,STE,ZZZ,A,2022,5,PSNS,,\n"
        )
        self.assertEqual(abs_erp.parse_api_csv(text), {"2": {"2021": 6547822, "2022": 6615232}})
        self.assertEqual(abs_erp.parse_api_csv("NoRecordsFound"), {})

    def test_sua_rows(self):
        rows = [
            {1: "SUA code", 2: "SUA name", 3: 2020.0, 4: 2021.0, 5: 2022.0},
            {1: "Units", 3: "no."},
            {1: "1031", 2: "Sydney", 3: 100.0, 4: 200.4, 5: 300.0},
            {1: "Total", 3: 1.0},
        ]
        self.assertEqual(abs_erp.parse_sua_rows(rows), {"1031": {"2020": 100, "2021": 200, "2022": 300}})

    def test_restrict_and_cols(self):
        self.assertEqual(abs_erp.restrict({"1": {"2020": 1, "2021": 2}}, 2021, 2021), {"1": {"2021": 2}})
        self.assertEqual(abs_erp.col_index("AB"), 28)

    def test_release_link(self):
        html = '<a href="/x/2025-26/32180DS0004_2001-26.xlsx">a</a>'
        self.assertEqual(
            abs_erp.find_release_link(html, "https://www.abs.gov.au/p", r"32180DS0004[^\"]*\.xlsx$"),
            "https://www.abs.gov.au/x/2025-26/32180DS0004_2001-26.xlsx",
        )


class GspParsing(unittest.TestCase):
    def test_parse(self):
        header = {1: "Unit", 2: "New South Wales ;  Gross state product ;  Current prices ;",
                  3: "New South Wales ;  Gross state product ;  Chain volume measures ;",
                  4: "Victoria ;  Gross state product ;  Current prices ;",
                  5: "Australian Capital Territory ;  Gross state product ;  Current prices ;",
                  6: "Australia ;  Gross domestic product ;  Current prices ;"}
        for i, n in enumerate(["Queensland", "South Australia", "Western Australia", "Tasmania", "Northern Territory"]):
            header[7 + i] = f"{n} ;  Gross state product ;  Current prices ;"
        row = lambda s, k: {1: s, **{c: float(k * c) for c in range(2, 12)}}
        rows = [header, row(45473.0, 1), row(45838.0, 2)]  # 2024-06-30, 2025-06-30
        r = abs_gsp.parse_gsp(rows)
        self.assertEqual((r["year"], r["fy"]), (2025, "2024-25"))
        self.assertEqual(r["states"]["1"], 2 * 2 * 1_000_000)  # col 2 (chain col 3 skipped)
        self.assertEqual(r["states"]["2"], 2 * 4 * 1_000_000)
        self.assertEqual(r["nation"], 2 * 6 * 1_000_000)
        self.assertEqual(set(r["states"]), set("12345678"))


if __name__ == "__main__":
    unittest.main()
