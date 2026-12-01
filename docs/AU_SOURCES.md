# Australian data sources (verified)

All URLs below were fetched with plain `curl -m 60` from the build container on 2026-12-01 unless marked **BLOCKED**.
Scratch copies lived in `/tmp/claude-0/aures/`. Pipeline is stdlib-only, so every pick is GeoJSON, CSV, JSON, or
a small xlsx (xlsx is a zip of XML; parse with `zipfile` + `xml.etree`, no openpyxl needed, or pre-convert).

Summary

| # | Need | Verdict |
|---|------|---------|
| 1 | ASGS 2021 boundaries (STE, SA4, SUA, GCCSA, LGA) | WORKS, ArcGIS REST GeoJSON, 0.4 to 1.2 MB each |
| 2 | Census 2021 GCP DataPacks | WORKS, zip of CSVs per geography (4.4 to 7.1 MB) |
| 3 | ERP / population growth | WORKS, ABS Data API CSV (STE, GCCSA, SA4, LGA) + xlsx for SUA |
| 4 | GSP by state, national GDP | WORKS, one xlsx (5220.0 Table 1), no API for states |
| 5 | Power stations, mines | WORKS via d28rz98at9flks.cloudfront.net (GeoJSON zip, xlsx). services.ga.gov.au is BLOCKED. Oil/gas fields: no keyless GeoJSON found |
| 6 | Land cover | NO stdlib-friendly raster found. Best: CHIRPS rainfall + ETOPO + ASGS remoteness (see section 6) |
| 7 | Ports, airports, roads, rail | WORKS via Natural Earth 10m on raw.githubusercontent.com; BITRE airport pax CSV |
| 8 | Elevation | WORKS, same ERDDAP `etopo180` dataset |
| 9 | Universities, World Heritage, parks | Partial: Wikipedia wikitext + MediaWiki coordinates API. No keyless research income or park visitor figures |

Attribution: ABS data CC BY 4.0 ("ABS data used with permission from the Australian Bureau of Statistics",
link to www.abs.gov.au). Geoscience Australia CC BY 4.0. Natural Earth public domain. NOAA public domain.
BITRE CC BY 3.0 AU. Wikipedia CC BY-SA 4.0.

---

## 1. ASGS 2021 boundaries (geo.abs.gov.au, ArcGIS REST)

Service root: `https://geo.abs.gov.au/arcgis/rest/services/ASGS2021/<LAYER>/MapServer` (also FeatureServer).
Available layers include ADD, AUS, CED, GCCSA, IARE, ILOC, IREG, LGA, MB, POA, RA, SA1, SA2, SA3, SA4, SAL, SED, SOS, SOSR,
STE, SUA, TR, UCL. Each has sublayers `0` (full-res polygon), `1` (`<NAME>_GEN`, generalised polygon) and `2`
(`<NAME>_PT`, one multipoint per area, a handy label point). `maxRecordCount` is 2000 on all of them, so every
layer except SA1/SA2/MB/SAL fits in one request (no paging needed).

Query template (JSON GeoJSON in WGS84):

```
https://geo.abs.gov.au/arcgis/rest/services/ASGS2021/<LAYER>/MapServer/1/query?where=1%3D1&outFields=<fields>&outSR=4326&f=geojson&maxAllowableOffset=<deg>&geometryPrecision=3
```

IMPORTANT: unsimplified is huge (STE is 75 MB). `maxAllowableOffset` is in the units of the output SR when
`outSR=4326` (degrees). 0.02 deg (about 2 km) for STE/SA4/GCCSA and 0.01 deg for SUA/LGA gave the sizes below.
Offset 0.02 keeps the Sydney harbour shape rough, so use 0.005 to 0.01 for SUA if city outlines matter.

| Layer | Query used | Features | Size | Fields (lower-case) |
|-------|-----------|----------|------|---------------------|
| STE/1 | offset 0.02 | 10 | 574 KB | `state_code_2021`, `state_name_2021`, `area_albers_sqkm` (also `aus_code_2021`, `change_flag_2021`) |
| SA4/1 | offset 0.02 | 108 | 677 KB | `sa4_code_2021`, `sa4_name_2021`, `gccsa_code_2021`, `gccsa_name_2021`, `state_code_2021`, `state_name_2021`, `area_albers_sqkm` |
| SUA/1 | offset 0.01 | 112 | 762 KB | `sua_code_2021`, `sua_name_2021`, `area_albers_sqkm` |
| GCCSA/1 | offset 0.02 | 35 | 590 KB | `gccsa_code_2021`, `gccsa_name_2021`, `state_code_2021`, `state_name_2021`, `area_albers_sqkm` |
| LGA/1 | offset 0.01 | 566 | 1.2 MB | `lga_code_2021`, `lga_name_2021`, `state_code_2021`, `area_albers_sqkm` |

Samples (properties): STE `{'state_code_2021':'1','state_name_2021':'New South Wales','area_albers_sqkm':800797.6591}`;
SA4 `{'sa4_code_2021':'101','sa4_name_2021':'Capital Region','gccsa_code_2021':'1RNSW','gccsa_name_2021':'Rest of NSW','state_code_2021':'1','area_albers_sqkm':51896.2444}`;
SUA `{'sua_code_2021':'1001','sua_name_2021':'Albury - Wodonga'}`.

Gotchas
- Field names are lower-case in GeoJSON output; codes are strings. STE codes: 1 NSW, 2 Vic, 3 Qld, 4 SA, 5 WA, 6 Tas, 7 NT, 8 ACT, 9 Other Territories, `Z` Outside Australia (null geometry).
- SUA includes 8 "Not in any Significant Urban Area (state)" remainder polygons (codes 1000, 2000, ...) and codes like `1031` Sydney, `2011` Melbourne. Real urban areas have `sua_code` not ending in `000`. Count of real SUAs is about 104.
- GCCSA and SA4 include non-spatial "No usual address", "Migratory - Offshore - Shipping" rows with `geometry: null`. Drop them. GCCSA ids are alphanumeric (`1GSYD`, `1RNSW`, `3GBRI`).
- SA4 has 108 rows; only 89 have geometry plus population; the rest are special codes (`797`, `799`, `Z`...).
- Geometry is MultiPolygon/Polygon with many islands (Tas, Qld, WA); filter tiny rings if the map is hex-based.
- `_GEN` and the full layer returned the same size when `maxAllowableOffset` was set, so either works; use the `_GEN` layer (`/1/`) to be safe.
- Point layer: `.../SUA/MapServer/2/query?where=sua_code_2021%3D'1031'&outFields=*&outSR=4326&f=geojson` gives a label point (multipoint).
- Join key to Census DataPacks: `sua_code_2021` equals `SUA_CODE_2021` as a string; STE `1`..`9`; SA4 `101`...

## 2. Census 2021 General Community Profile DataPacks

URL pattern (verified, `Content-Type: application/zip`, no redirect):

```
https://www.abs.gov.au/census/find-census-data/datapacks/download/2021_GCP_<GEO>_for_AUS_short-header.zip
```

`<GEO>` verified: `AUS` (4.45 MB), `STE` (4.74 MB), `SA4` (7.09 MB), `SUA` (6.88 MB). `long-header` variants 404. Licence CC BY 4.0.

Zip layout: `2021 Census GCP <Geography Name> for AUS/2021Census_<TABLE>_AUST_<GEO>.csv` (for AUS the file is `..._AUS_AUS.csv`),
119 CSVs per geography, plus `Metadata/Metadata_2021_GCP_DataPack_R1_R2.xlsx` (sheet 1 = table list; sheet 2 = every column,
short name to long description) and `Readme/`. First column is the geography key:
`AUS_CODE_2021`, `STE_CODE_2021`, `SA4_CODE_2021`, `SUA_CODE_2021`. Row counts: AUS 1, STE 9, SA4 107, SUA 111.
Values are integers (counts) except G02 and the percent columns in G43. Table names with letters (A, B, C...) are splits of one wide table.

Sample G01 (AUS file): `AUS_CODE_2021=AUS, Tot_P_M=12545154, Tot_P_F=12877635, Tot_P_P=25422788`.
Sample G02 (AUS): `Median_age_persons=38, Median_mortgage_repay_monthly=1863, Median_tot_prsnl_inc_weekly=805, Median_rent_weekly=375, Median_tot_fam_inc_weekly=2120, Average_num_psns_per_bedroom=0.8, Median_tot_hhd_inc_weekly=1746, Average_household_size=2.5`.

Suffix convention in every table: `_M` males, `_F` females, `_P` persons; age cells end `_15_19`, `_20_24`, ..., `_85ov`, `_Tot`.

Tables you asked for (file token in brackets):

- G01 [`G01`] 109 cols: `Tot_P_M|F|P`; age groups `Age_0_4_yr_P`, `Age_5_14_yr_P`, `Age_15_19_yr_P`, `Age_20_24_yr_P`, `Age_25_34_yr_P`, `Age_35_44_yr_P`, `Age_45_54_yr_P`, `Age_55_64_yr_P`, `Age_65_74_yr_P`, `Age_75_84_yr_P`, `Age_85ov_P`; `Indigenous_P_Tot_P`; `Birthplace_Australia_P`, `Birthplace_Elsewhere_P`; `Lang_used_home_Eng_only_P`, `Lang_used_home_Oth_Lang_P`; `Australian_citizen_P`; `High_yr_schl_comp_Yr_12_eq_P`; `Count_psns_occ_priv_dwgs_P`.
- G02 [`G02`] 9 cols: `Median_age_persons`, `Median_mortgage_repay_monthly`, `Median_tot_prsnl_inc_weekly`, `Median_rent_weekly`, `Median_tot_fam_inc_weekly`, `Average_num_psns_per_bedroom`, `Median_tot_hhd_inc_weekly`, `Average_household_size`.
- G04 [`G04A`, `G04B`] age by sex, single years plus 5-year bands: `Age_yr_<n>_<M|F|P>` and `Age_yr_<lo>_<hi>_<M|F|P>` (e.g. `Age_yr_0_P`, `Age_yr_15_19_P`), `Age_yr_100_yr_over_P`, `Tot_M|F|P`; A and B split the columns (201 each). For coarse age bands use G01.
- G09 [`G09A`..`G09H`] country of birth by age by sex: `<M|F|P>_<Country>_<0_4|5_14|15_24|25_34|35_44|45_54|55_64|65_74|75_84|85ov|Tot>`, e.g. `M_Afghanistan_0_4`, `P_India_Tot`; countries are split alphabetically across the 8 files (A: Afghanistan..Iran, H: ..., `COB_ns`, `Tot`, `Elsewhere`). Find the file holding a country by scanning headers. Totals are the `_Tot` columns.
- G17 [`G17A`,`G17B`,`G17C`] total personal income (weekly) by age by sex: `<M|F|P>_<band>_<age>`, bands `Neg_Nil_income`, `1_149`, `150_299`, `300_399`, `400_499`, `500_649`, `650_799`, `800_999`, `1000_1249`, `1250_1499`, `1500_1749`, `1750_1999`, `2000_2999`, `3000_3499`, `3500_more`, `PI_NS`, `Tot`; persons totals per band are `P_<band>_Tot` (in G17B/G17C). Age part is `15_19_yrs`...`85ov`, `Tot`.
- G33 [`G33`] household income bands by household type, 61 cols: `HI_<lo>_<hi>_Tot` (`HI_1_149_Tot` ... `HI_4000_more_Tot`), `Negative_Nil_income_Tot`, `Tot_Family_households`, `Tot_Non_family_households`, `Tot_Tot`.
- G37 [`G37`] tenure x dwelling structure, 73 cols (home ownership): `O_OR_Total` (owned outright), `O_MTG_Total` (owned with mortgage), `R_Tot_Total` (renting, all landlord types), `R_RE_Agt_Total`, `R_ST_h_auth_Total`, `R_Com_Hp_Total`, `Oth_ten_type_Total`, `Ten_type_NS_Total`, `Total_Total`; dwelling-structure splits `*_DS_Sep_house`, `*_DS_Flat_apart`, etc. Owner share = (`O_OR_Total`+`O_MTG_Total`)/`Total_Total`.
- G40 [`G40`] rent bands by landlord type (`R_1_74_LT_Real_estate_agent`, ..., `Tot_Tot`). Median rent itself is in G02.
- G43 [`G43`] the best single table for labour and education, 113 cols, columns `_M/_F/_P`: `P_15_yrs_over_P`; `lfs_Emplyed_wrked_full_time_P`, `lfs_Emplyed_wrked_part_time_P`, `lfs_Employed_away_from_work_P`, `lfs_Unmplyed_lookng_for_wrk_P`, `lfs_Tot_LF_P`, `lfs_N_the_labour_force_P`; ready-made percentages `Percent_Unem_loyment_P`, `Percnt_LabForc_prticipation_P`, `Percnt_Employment_to_populn_P`; qualifications `non_sch_qual_PostGrad_Dgre_P`, `non_sch_qual_Gr_Dip_Gr_Crt_P`, `non_sch_qual_Bchelr_Degree_P`, `non_sch_qual_Advnd_Dip_Dip_P`, `non_sch_qual_CertTot_Level_P`; migration `Migtn_Lvd_same_add_1_yr_ago_P`, `Migtn_Lvd_Diff_add_1_yr_ago_P`, `..._5_yrs_ago_P`. Bachelor-plus = PostGrad + Gr_Dip + Bchelr, divided by `P_15_yrs_over_P`.
- G46 [`G46A`,`G46B`] labour force status by age by sex, verified token list: `<M|F|P>_<status>_<age>` with status `Emp_FullT`, `Emp_PartT`, `Emp_awy_f_wrk`, `Hours_wkd_NS`, `Tot_Emp`, `Unem_look_FTW`, `Unem_look_PTW`, `Tot_Unemp`, `Tot_LF`, `Not_in_LF`, `LFS_NS`, `Tot`; age `15_19`..`85ov`, `Tot` (e.g. `P_Tot_Unemp_Tot`, `P_Tot_LF_Tot`; M and F are mostly in G46A, F-totals and P in G46B). G43 already has the headline rates.
- G49 [`G49A`,`G49B`] level of qualification by age by sex, verified: `<M|F|P>_<level>_<age>` and `<M|F|P>_<level>_Total` (note `_Total`, not `_Tot`), level tokens `PGrad_Deg`, `GradDip_and_GradCert`, `BachDeg`, `AdvDip_and_Dip`, `Cert_III_IV`, `Cert_I_II`, `Cert_Levl_nfd`, `Cert_Lev_Tot`, `Lev_Edu_IDes`, `Lev_Edu_NS`, `Tot`; e.g. `P_BachDeg_Total`, `P_PGrad_Deg_Total`, `P_Tot_Total` (P columns are in G49B, M/F split across G49A).
- G54 [`G54A`..`G54D`] industry of employment by age by sex. Industry token, then age. Persons total per industry is `P_<token>_Tot` (in G54C; `P_ID_NS_Tot`, `P_Oth_scs_Tot`, `P_Tot_Tot` in G54D). Males `M_<token>_Tot` in G54A/B, females `F_<token>_Tot` in G54B/C.
  ANZSIC division to column token:
  A `Ag_For_Fshg`, B `Mining`, C `Manufact`, D `El_Gas_Wt_Waste`, E `Constru`, F `WhlesaleTde`, G `RetTde`, H `Accom_food`, I `Trans_post_wrehsg`, J `Info_media_teleco`, K `Fin_Insur`, L `RtnHir_REst`, M `Pro_scien_tec`, N `Admin_supp`, O `Public_admin_sfty`, P `Educ_trng`, Q `HlthCare_SocAs`, R `Art_recn`, S `Oth_scs`, plus `ID_NS` (inadequately described/not stated) and `Tot`.
  Example full column: `P_Mining_Tot`, `F_HlthCare_SocAs_Tot`, `M_Constru_Tot`.
- G55 [`G55A`..] industry by hours worked (same tokens). G53 [`G53A..C`] qualification by industry (`<M|F>_<industry>_<PD|GD_GC|BD|AdD_D|...>`, sub-bachelor groups).
- G60 [`G60A`,`G60B`] occupation by age by sex, verified: age-specific `<M|F|P><age>_<occ>` (e.g. `F15_19_Managers`, `P25_34_Professionals`; age is glued without underscore after the sex letter) and per-occupation totals `<M|F|P>_Tot_<occ>` (e.g. `M_Tot_Managers`, `F_Tot_Labourers`, `F_Tot_Tot`), where occ is `Managers`, `Professionals`, `TechnicTrades_W` (or `_Wrs` in some age columns), `CommunPersnlSvc_W`, `ClericalAdminis_W`, `Sales_W`, `Mach_oper_drivers`, `Labourers`, `Occu_ID_NS`, `Tot`. M/F in G60A, P in G60B.
- G62 [`G62`] method of travel to work, 109 cols: `One_method_Train_P`, `One_method_Bus_P`, `One_method_Ferry_P`, `One_met_Tram_or_lt_rail_P`, `One_met_Taxi_or_Rideshare_P`, `One_method_Car_as_driver_P`, `One_method_Car_as_passenger_P`, `One_method_Truck_P`, `One_method_Motorbike_scootr_P`, `One_method_Bicycle_P`, `One_method_Other_P`, `One_method_Walked_only_P`, `One_method_Tot_one_method_P`, `Two_methods_*`, `Three_meth_*`, `Worked_home_P`, `Did_not_go_to_work_P`, `Method_travel_to_work_ns_P`, `Tot_P`. Public transport share = (Train+Bus+Ferry+Tram) one-method cols / `Tot_P`.
- Internet / broadband: NOT in the 2021 GCP (no table or column mentions "internet", checked all 17k column descriptions). 2021 Census did not ask the question; use a different proxy or drop that metric.
- Other useful: G07 Indigenous by age; G08 ancestry; G14 religion; G16 school completion; G27 relationships; G29 family composition; G34 motor vehicles; G36 dwelling structure; G38 mortgage repayment; G41 dwelling by bedrooms; G56 industry x occupation; G57-G59 family income x labour status.

Gotchas
- Header names are the `Short` column of the metadata sheet; abbreviations are inconsistent (e.g. `lfs_Emplyed_wrked_full_time_P`); always look names up in the metadata xlsx or the CSV header, never guess.
- Rows for the "Not in any SUA (state)" remainders (`SUA_CODE_2021` 1000, 2000, ..., 8000?) are included, the SUA CSV has 111 rows vs 112 geometries (one special has no data).
- Count tables are subject to ABS perturbation; sums of parts may differ from totals by a few.
- SA4 zip has SA4 key `SA4_CODE_2021` as 3-digit strings (`101`).

Parsing example (stdlib): `csv.DictReader(zf.open(name.replace('\\','/')))`, first column = geography code.

## 3. Estimated resident population (growth)

ABS Data API, keyless, SDMX. Base: `https://data.api.abs.gov.au/rest/data/<AGENCY>,<DATAFLOW>,<VERSION>/<KEY>?<params>`.
Dataflow `ABS_ANNUAL_ERP_ASGS2021` v1.2.0 "ERP by SA2 and above (ASGS Edition 3), 2001 onwards".
Dimensions: `MEASURE.REGION_TYPE.ASGS_2021.FREQ` (measure `ERP`, FREQ `A`). Region types in the flow: AUS, STE, SA4, SA3, SA2, GCCSA, RA, SOS...; **SUA and UC give `NoRecordsFound`** (SUA lives only in the Regional Population xlsx, below).

Working queries (send `Accept: application/vnd.sdmx.data+csv`; verified):

```
curl -H "Accept: application/vnd.sdmx.data+csv" "https://data.api.abs.gov.au/rest/data/ABS,ABS_ANNUAL_ERP_ASGS2021,1.2.0/ERP.STE..A?startPeriod=2021"
curl -H "Accept: application/vnd.sdmx.data+csv" "https://data.api.abs.gov.au/rest/data/ABS,ABS_ANNUAL_ERP_ASGS2021,1.2.0/ERP.SA4..A?startPeriod=2021"
curl -H "Accept: application/vnd.sdmx.data+csv" "https://data.api.abs.gov.au/rest/data/ABS,ABS_ANNUAL_ERP_ASGS2021,1.2.0/ERP.GCCSA..A?startPeriod=2021"
curl -H "Accept: application/vnd.sdmx.data+csv" "https://data.api.abs.gov.au/rest/data/ABS,ABS_ANNUAL_ERP_ASGS2021,1.2.0/ERP.AUS..A?startPeriod=2021"
```

Sizes: STE 3 KB (45 rows), SA4 31 KB (445 rows = 89 areas x 5 years), AUS 0.5 KB. Years returned: 2021, 2022, 2023, 2024, 2025 (ERP at 30 June). Latest = 2025.
CSV columns: `DATAFLOW,MEASURE,REGION_TYPE,ASGS_2021,FREQ,TIME_PERIOD,OBS_VALUE,UNIT_MEASURE,OBS_STATUS,OBS_COMMENT`.
Sample row: `ABS:ABS_ANNUAL_ERP_ASGS2021(1.2.0),ERP,STE,2,A,2021,6547822,PSNS,,`; AUS 2021 = 25,685,412; 2022 = 26,018,721.
Join `ASGS_2021` to `STE`/`SA4` codes (`1`..`9`; `101`..) and GCCSA codes (`1GSYD`, `3GBRI`, `4RSAU`).
LGA flows exist too: `ABS_ANNUAL_ERP_LGA2025` v1.0.0 (age/sex) and `ERP_LGA2025`. A dataflow list: `curl -H "Accept: application/vnd.sdmx.structure+json" https://data.api.abs.gov.au/rest/dataflow/ABS` (3.8 MB).
Alt host `api.data.abs.gov.au` is listed as reachable but `data.api.abs.gov.au` is the one verified.

SUA population (needed for city growth): Regional population 2024-25 datacube
`https://www.abs.gov.au/statistics/people/population/regional-population/2024-25/32180DS0004_2001-25.xlsx` (300 KB), sheet `Table 2` = ERP for Significant Urban Areas, 30 June 2001 to 2025. Layout: cols `SUA code`, `SUA name`, then one column per year (2001 ... 2025); header row 5 has years, row 6 units, data from row 7. Sample: `1031, Sydney, 3767030 (2001) ...`; `2011, Melbourne, 3428284 (2001)`. Other tables in the same file: Table 1 LGA, Table 3 Remoteness Areas, 4 CED, 5 SED. Latest-release pages move yearly: `https://www.abs.gov.au/statistics/people/population/regional-population/latest-release` lists the current xlsx links (this run: `2024-25/32180DS0001..0006`, `Data-cubes-all.zip`). DS0003 = SA2/SA3/SA4/GCCSA/STE 2001-2025, DS0005/0006 = components of change (births, deaths, migration) 2021-22 to 2024-25.

## 4. Gross State Product and national GDP

The Data API has no state-level national accounts dataflow (ANA_AGG, ANA_EXP, ANA_IND_GVA, ANA_INC are national; `ANA_SFD` is state final demand; queries with a state key returned `NoRecordsFound`). Use the State Accounts time-series workbook:

```
https://www.abs.gov.au/statistics/economy/national-accounts/australian-national-accounts-state-accounts/2025-26-financial-year/5220001_Annual_Gross_State_Product_All_States.xlsx
```
(95 KB, found via `.../australian-national-accounts-state-accounts/latest-release` hrefs; the folder name changes each release, so scrape the page for `5220001_*.xlsx`.) Per-state files `5220002_Annual_NSW.xlsx` ... `5220009_Annual_ACT.xlsx` (GSP by industry) and `All_time_series_spreadsheets.zip` are in the same folder.

Sheet `Data1` (ABS time-series layout): row 1 = series description, row 10 = Series ID, rows 11+ = one row per year (col A = date, `2026-06-01` = FY2025-26... latest). Current-prices columns (index in Data1, description, series id; value 2024-25 then latest 2025-26, $ millions):

| col | Series | ID | prior yr | latest yr |
|-----|--------|----|----------|-----------|
| 73 | New South Wales ; Gross state product: Current prices | A2336320R | 862,659 | 907,428 |
| 74 | Victoria | A2336321T | 642,396 | 674,894 |
| 75 | Queensland | A2336322V | 535,132 | 562,806 |
| 76 | South Australia | A2336323W | 158,316 | 169,337 |
| 77 | Western Australia | A2336324X | 451,636 | 477,711 |
| 78 | Tasmania | A2336325A | 44,703 | 47,249 |
| 79 | Northern Territory | A2336326C | 35,398 | 37,249 |
| 80 | ACT | A2336327F | 58,513 | 61,823 |
| 81 | Australia ; Gross domestic product: Current prices | A2336328J | 2,788,754 | 2,938,497 |

GSP per capita current prices: cols 100 to 108 (`A2336248J` NSW ... `A2336256J` Australia; AUS 105,717). Chain volume measures are cols 1 to 9. Find columns by matching the header text, not index, because layouts shift. Unit `$ Millions`. Licence CC BY 4.0.
Gotcha: dates are Excel serials in raw XML (use `openpyxl`-free decode: serial 46204 etc.); the Data1 sheet header rows are stacked (description, unit, series type, data type, frequency, collection month, start, end, obs, ID).

## 5. Energy and mining

`services.ga.gov.au` (ArcGIS REST/WFS/WMS) is **BLOCKED** for plain curl: every path returns an AWS CloudFront `403 Request blocked` (checked `/gis/rest/services`, `/gis/rest/services/National_Electricity_Infrastructure/MapServer`, WFS). Do not try to bypass it (a browser-style User-Agent was explicitly not allowed here). Use the same GA datasets as static downloads on `d28rz98at9flks.cloudfront.net` (reachable; the host root returns AccessDenied but file paths work):

Power stations (GA National Electricity Infrastructure, CC BY 4.0):
```
https://d28rz98at9flks.cloudfront.net/150022/150022_01_1.zip   (5.4 MB zip; contains JSON/Major_Power_Stations.geojson 429 KB, Electricity_Transmission_Lines.geojson 17 MB, Electricity_Transmission_Substations.geojson 1 MB)
```
Other formats: `150022/150022_00_1.zip` is the File GDB. A newer "Electricity Infrastructure" GDB is `151179/151179_01_1.zip` (3 MB, GDB only, not parseable in stdlib).
Major_Power_Stations.geojson: 569 Point features, WGS84. Properties: `OBJECTID, FEATURETYPE, DESCRIPTION, CLASS ('Renewable'/'Non-renewable'?), GA_GUID, NAME, OPERATIONALSTATUS, OWNER, GENERATIONTYPE, PRIMARYFUELTYPE, PRIMARYSUBFUELTYPE, GENERATIONMW, GENERATORNUMBER, LOCALITY, STATE, SPATIALCONFIDENCE, REVISED (epoch ms), COMMENT, X_COORDINATE, Y_COORDINATE`.
Sample: `{'NAME':'Repulse','CLASS':'Renewable','OPERATIONALSTATUS':'Operational','OWNER':'Hydro-Electric Corporation (Tasmania)','GENERATIONTYPE':'Hydroelectric - Gravity','PRIMARYFUELTYPE':'Water','GENERATIONMW':28,'LOCALITY':'Ouse','STATE':'Tasmania','X_COORDINATE':146.646965,'Y_COORDINATE':-42.507682}`.
Fuel counts: Natural Gas 136, Wind 94, Solar 86, Water 76, Biogas 51, Distillate 50, Coal 36 (30.3 GW), Biomass 25, Diesel 5, Coal Seam Methane 4, other 5. MW totals: Coal 30,337, Natural Gas 20,665, Water 8,523, Wind 7,320, Solar 5,862. Largest: Eraring 2,880 MW, Bayswater 2,640, Liddell 2,200 (listed though closed/closing), Loy Yang A 2,180.
Gotchas: filter `OPERATIONALSTATUS == 'Operational'` (548; 10 Decommissioned, 6 Non-Operational, 5 Proposed). `STATE` is the full name. 163 rows have null `GENERATORNUMBER`; some `GENERATIONMW` are null or 0. Some stations appear as separate rows per generating unit/fuel, so group by `NAME`+`STATE`.

Operating mines (GA Australian Operating Mines 2021 dataset, eCat 147010, CC BY 4.0):
```
https://d28rz98at9flks.cloudfront.net/147010/147010_00_0.xlsx   (88 KB)
```
Sheet 2 columns: `Name, State, Latitude, Longitude, Status, Commodity Group`. 487 mines (March 2022 edition). Sample: `A1, VIC, -37.5051, 146.1997, Operating, 'Precious metals - Au, Ag'`; `Abel, NSW, -32.818419, 151.621127, 'Care and maintenance', Coal`. Status: Operating 316, Care and maintenance 99, Developing mine 72 (note two spellings `Developing mine` / `Developing Mine`). Commodity groups: Precious metals 127, Coal 111, Iron ore 58, Battery/alloy metals 50, Base metals (Cu) 42, Heavy mineral sands 28, Base metals (Zn, Pb) 19, Bauxite 12, Lithium 9, REE 7, Other metals 6, High-purity 5, Fertiliser 4, Uranium 3, Graphite 3, Diamond 2. The xlsx has trailing totals/header rows to skip. No production tonnage in this file (GA's "Australian Mines Atlas" has it but the API is on the blocked host).
Older/other: `Operating Mines OZMIN 2015` zip on data.gov.au (shapefile).

Oil and gas fields / petroleum basins: no keyless GeoJSON/CSV found on reachable hosts. data.gov.au lists "Oil and Gas Field Locations of Australia" (ZIP, shapefile, bioregional assessment programme, c.2015) and GA "Oil and Gas Pipelines of Australia" (`https://d28rz98at9flks.cloudfront.net/66016/66016_pipelines.zip`, shapefile); WA fields come via `slip.wa.gov.au` (not reachable). Shapefile (.shp/.dbf) can be parsed in stdlib with `struct` if needed (point geometry is easy), or hard-code about 25 well-known fields (North West Shelf, Gorgon, Bass Strait, Cooper Basin, Surat/Bowen CSG) with a Wikipedia citation.

## 6. Land cover

Nothing works end to end for a keyless, stdlib-parseable class grid:
- DEA Land Cover (`ows.dea.ga.gov.au`, `maps.dea.ga.gov.au`): connection fails (host not allow-listed). `dea-public-data.s3-website-ap-southeast-2.amazonaws.com` also not on the allow-list.
- GA Dynamic Land Cover Dataset v2.1: `https://d28rz98at9flks.cloudfront.net/83868/DLCDv2-1.zip` (268 MB) contains only 13 EVI GeoTIFFs (287 MB each uncompressed, 250 m), NOT the class raster; the class map is not on a reachable host. WMS is on blocked `services.ga.gov.au`.
- NVIS v4.1 Major Vegetation Groups (CC BY 4.0): `https://data.gov.au/data/dataset/8bb2b104-dd6e-47f3-88b3-e4a5602c5f5c/resource/9f0fc825-1275-4d23-82f3-df42f5966eb5/download/57c8ee5c-43e5-4e9c-9e41-fd5012536374.zip` (132 MB, 100 m Albers ESRI grid; not stdlib friendly; reachable but impractical). NVIS 5.1 is on environment.gov.au (not allow-listed).
- ABARES catchment scale land use (CLUM): ZIP/arcgrid on data.gov.au or agriculture.gov.au (not allow-listed); WMS on data.gov.au geoserver exists but not tested.
- NOAA ERDDAP (`coastwatch.pfeg.noaa.gov`): searches for land cover/NDVI/EVI/vegetation return only ocean products. No land cover.

What does work (recommended terrain recipe): infer biome from rainfall + elevation + latitude:
```
https://coastwatch.pfeg.noaa.gov/erddap/griddap/chirps20GlobalAnnualP05.csv?precip%5B(2023-01-01T00:00:00Z)%5D%5B(-44):10:(-9)%5D%5B(112):10:(154)%5D
```
CHIRPS v2.0 annual precipitation, mm/year, 0.05 degree; stride 10 = 0.5 degree (about 55 km); 6,035 rows, 278 KB; columns `time,latitude,longitude,precip`; ocean = `NaN`; years 1981 to the latest `time` step (the dataset's `time_coverage_end` is 2024-01-01; `2023-01-01T00:00:00Z` verified). Use stride 2 or 3 (0.1 to 0.15 degree) for hex-level detail (about 10 to 25 times larger, still a few MB). Note the dataset ID is `chirps20GlobalAnnualP05` with longitude -180..180 (no `_LonPM180` variant exists). Public data (CC0).
Combine with ASGS: `Section of State`/`Remoteness Areas` polygons (ASGS2021 `RA`, `SOS` layers) give urban/rural classes, and SUA polygons give built-up areas, so "suburbs" tiles come from SUA and "farmland" can be approximated by "rainfall above 400 mm and inside a populated SA4 outside SUA". If real land cover is desired, the pipeline can ship a pre-built class grid committed as a small asset instead of downloading.

## 7. Infrastructure (ports, airports, roads, rail)

The existing `pipeline/sources/natural_earth.py` uses Natural Earth v5.1.2 GeoJSON from raw.githubusercontent.com: `ne_50m_admin_0_countries`, `ne_50m_lakes`, `ne_50m_rivers_lake_centerlines` (class `NaturalEarth`), and `ne_10m_roads`, `ne_10m_railroads` (class at line 83 in that file); `BBOX = (-132, 20, -60, 56)` is hardcoded for the US and must change to `(112, -44, 154, -9)` for Australia.

Files (all verified, base `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/`):

| File | Size | Features world / in AU bbox | Notes |
|------|------|-----------------------------|-------|
| `ne_10m_airports.geojson` | 1.2 MB | 893 / 18 | props `name`, `iata_code`, `gps_code`, `type` (`major`, `mid`, `major and military`), `scalerank`, `wikipedia`; includes Port Moresby (PNG) |
| `ne_10m_ports.geojson` | 279 KB | 1,081 / 51 | props `name`, `scalerank`, `featurecla`, `website`; includes Daru, Kupang, Alotau, Port Moresby (not Australia) |
| `ne_10m_roads.geojson` | 50 MB | 56,600 / 509 | props `type` (`Major Highway` 360, `Secondary Highway` 90, `Road`, `Track`, `Ferry Route`, `Unknown`), `name` (often null in AU), `expressway`, `continent` (`Oceania`, `Asia`), `sov_a3` is null; AU subset 718 KB |
| `ne_10m_railroads.geojson` | 40 MB | 25,413 / 486 | props `category`, `electric`, `mult_track`; AU subset 1.8 MB |
| `ne_10m_urban_areas.geojson` | 28 MB | 11,878 / 125 | `area_sqkm` |
| `ne_10m_populated_places.geojson` | 19 MB | 7,342 / 230 | `NAME`, `LATITUDE`, `LONGITUDE`, `POP_MAX`, `ADM1NAME` |

Mirrors: `https://naciscdn.org/naturalearth/10m/cultural/ne_10m_airports.zip` (shapefile zip, HTTP 200). The 50 MB roads/rail files are heavy; filter by bbox as the existing module does.
Gotchas: in AU the NE port list is only 51 points and has no tonnage (original used ranked tonnage). No keyless BITRE port throughput found. Name AU ports manually by tonnage: Port Hedland, Dampier, Newcastle, Hay Point/Dalrymple Bay, Gladstone, Port Walcott, Brisbane, Port Kembla, Melbourne, Fremantle (Wikipedia/BITRE publications).
Better airport data (BITRE, CC BY 3.0 AU, data.gov.au dataset `airport-traffic-data`):
`https://data.gov.au/data/dataset/cc5d888f-5850-47f3-815d-08289b22f5a8/resource/b90f4957-1fc7-405e-92ba-8183e7395089/download/yej_pax_web.csv` (236 KB, years ended June 1986 to 2024, 3,729 rows). Columns: `AIRPORT,Year_Ended_June,Rank,Dom_Pax_In,Dom_Pax_Out,Dom_Pax_Total,Int_Pax_In,Int_Pax_Out,Int_Pax_Total,Pax_In,Pax_Out,Pax_Total`. Sample: `TOTAL AUSTRALIA,1986,-,14543928,14543928,29087856,2767413,2656964,5424377,17311341,17200892,34512233`. Airport names are upper case (`WOLLONGONG`); no coordinates, so join to NE `ne_10m_airports` by IATA/name or a small hand table. Calendar-year variant: `.../resource/f0fbdc3d-1a82-4671-956f-7fee3bf9d7f2/download/yed_pax_web.csv`. Aircraft movements: `yej_acm_web.csv` (resource `ffeb5841-82c9-4518-aed4-622d100a1bfd`). Monthly: `mon_pax_web.csv` (resource `38bdc971-cb22-4894-b19a-814afc4e8164`).
National road/rail from GA (`services.ga.gov.au` `Foundation_Transport_...`) is blocked; GA Foundation Spatial Data is on cloudfront as FGDB only.

## 8. Elevation (ETOPO via ERDDAP)

`pipeline/sources/etopo.py` uses `https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.csv?altitude[(lat0):STRIDE:(lat1)][(lon0):STRIDE:(lon1)]`. It works unchanged for Australia. Verified:

```
https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.csv?altitude%5B(-44):5:(-9)%5D%5B(112):5:(154)%5D
```
Result: 212,607 lines (header, units line, then 212,605 data rows, 421 rows x 505 columns), 7.4 MB, ~9 km spacing. Format identical to the US run: line 1 `latitude,longitude,altitude`, line 2 `degrees_north,degrees_east,m`, then `-44.0,112.0,-4179`. Negative = ocean depth. Lon is -180..180 so no wrap. To cover PNG/Timor margins widen to lat (-46)..(-8), lon (110)..(156). Public domain. Change `LAT, LON = (-44, -9), (112, 154)` and the filename.
Stride 3 (about 5.5 km) is about 20 MB; stride 2 about 45 MB (may hit ERDDAP size limits).

## 9. Universities, World Heritage, parks

Universities (Wikipedia): `https://en.wikipedia.org/w/index.php?title=List_of_universities_in_Australia&action=raw` (37 KB wikitext, HTTP 200). One `{| class="wikitable sortable"` table; per row cells in order: University (`[[Name]]`), Type, Campus (list of linked suburbs), State/Territory (`{{flagicon|AU-SA}} [[South Australia|SA]]`), Estab., University status, then ranks: Times, ARWU, QS, US News, CWTS (`N/A` or numbers; data-sort-value 100000 for N/A). No research income or student counts.
Coordinates: MediaWiki API on the same host works with a descriptive User-Agent:
`https://en.wikipedia.org/w/api.php?action=query&prop=coordinates&titles=University of Sydney|Australian National University&format=json&formatversion=2` returns `{"coordinates":[{"lat":-33.8875,"lon":151.19,"primary":true}]}` (batch up to 50 titles). The `action=parse` API returned HTTP 429 after several calls; the `index.php?action=raw` form and `action=query` worked. Be gentle: sleep between calls, cache.
Research income / student numbers: the official HERDC/uCube data lives at `www.education.gov.au` (not reachable from here) and is not on data.gov.au as a table. Fallback for the "science" yield: use the university rankings above (ARWU/QS rank) or hard-code Group of Eight membership (Adelaide, ANU, Melbourne, Monash, NSW, Queensland, Sydney, WA); document it as a rule.

World Heritage (Wikipedia): `https://en.wikipedia.org/w/api.php?action=parse&page=List of World Heritage Sites in Australia&prop=wikitext&format=json&formatversion=2` (44 KB; or `index.php?title=List_of_World_Heritage_Sites_in_Australia&action=raw`). Table rows: `! scope="row" | [[Kakadu National Park]]`, image, `| [[Northern Territory]]`, year listed (`1981`), UNESCO id + criteria (`147quater; i, vi, vii, ix, x (mixed)`), description. The table has no coordinates; fetch each article's with the `prop=coordinates` query above (Kakadu -13.1, 132.6; Great Barrier Reef -16.4, 145.8). A simple regex captured 13 of the sites; some rows have different link forms (K'gari etc.), so parse by splitting on `|-` rows instead.

National park visitor numbers: no keyless dataset found on reachable hosts (parks.gov.au / state NPWS not allow-listed; data.gov.au search returned only NSW walking tracks). Use a hand-curated list of 10 to 15 parks with published figures (Parks Australia annual reports, state park agencies) or rank parks by area from NE/ABS instead.

---

### Blocked or unavailable hosts

| Host | Observation | Alternative |
|------|-------------|-------------|
| services.ga.gov.au | CloudFront 403 "Request blocked" for curl on every path | static GA downloads on `d28rz98at9flks.cloudfront.net` |
| ows.dea.ga.gov.au, maps.dea.ga.gov.au, dea-public-data.s3 | no connection | none; use rainfall + ASGS (section 6) |
| www.education.gov.au | no connection | Wikipedia rankings |
| ecat.ga.gov.au | GeoNetwork 500 on legacy search (`Use ES search instead`) | catalog browsing is possible via its ES API; not needed |
| SLIP WA, AURIN gatekeeper | not allow-listed | none |
| api.data.abs.gov.au | not tested; `data.api.abs.gov.au` works | use `data.api.abs.gov.au` |

### Pipeline hints

- Skills candidate (repeated more than 3 times): "download+unzip+extract a DataPack CSV column set by short name" and "ABS Data API CSV fetch". Both are small stdlib helpers worth sharing in one `pipeline/sources/_abs.py`.
- Cache sizes for a full fetch: GCP zips ~23 MB, ERP/GSP < 1.5 MB, GeoJSON < 4 MB, NE subsets ~3 MB, ETOPO 7 MB, CHIRPS 0.3 MB, GA power zip 5.4 MB (extract the single GeoJSON), mines xlsx 0.09 MB.
