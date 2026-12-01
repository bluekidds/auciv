// Terrain tables. world.json v2 ships its own `tables` (water / relief / cover); these are the fallbacks used
// when a field is missing, and the v1 `terrain` codes, which are translated into the v2 arrays.
import { parseHex } from "./color.js";

// v1 terrain codes (pipeline/build/world.py before v2). Only used to derive water/relief from old files.
export const V1_TERRAIN = [
  { id: 0, name: "Ocean", water: 1 }, { id: 1, name: "Coast", water: 2 }, { id: 2, name: "Lake", water: 3 },
  { id: 3, name: "Lowlands" }, { id: 4, name: "Plains" }, { id: 5, name: "High plains" }, { id: 6, name: "Plateau" },
  { id: 7, name: "Hills", relief: 1 }, { id: 8, name: "Mountains", relief: 2 }, { id: 9, name: "Alpine", relief: 3 },
];

export const DEFAULT_TABLES = {
  water: [
    { id: 0, name: "Land", name_zh: "陸地" },
    { id: 1, name: "Ocean", name_zh: "海洋", color: "#1b4266", rule: "Water deeper than ~200 m, away from land.", rule_zh: "水深超過約 200 公尺且遠離陸地。" },
    { id: 2, name: "Coast", name_zh: "海岸", color: "#2d6d97", rule: "Water next to land or shallower than 200 m.", rule_zh: "鄰近陸地或水深不到 200 公尺的水域。" },
    { id: 3, name: "Lake", name_zh: "湖泊", color: "#3a80b0", rule: "Hex centre inside a Natural Earth lake.", rule_zh: "六角格中心位於 Natural Earth 湖泊內。" },
  ],
  relief: [
    { id: 0, name: "Flat", name_zh: "平地", rule: "Gentle terrain.", rule_zh: "地勢平緩。" },
    { id: 1, name: "Hills", name_zh: "丘陵", rule: "Rough terrain inside the hex.", rule_zh: "六角格內地形起伏。" },
    { id: 2, name: "Mountains", name_zh: "山地", rule: "Very rough or high terrain.", rule_zh: "地形非常崎嶇或高聳。" },
    { id: 3, name: "Peaks", name_zh: "高峰", rule: "Alpine heights.", rule_zh: "高山地帶。" },
  ],
  cover: [
    { id: 0, key: "none", name: "Unknown", name_zh: "未知" },
    { id: 1, key: "forest_deciduous", name: "Deciduous forest", name_zh: "落葉林", color: "#4f7a35" },
    { id: 2, key: "forest_evergreen", name: "Evergreen forest", name_zh: "常綠林", color: "#2f5f3a" },
    { id: 3, key: "forest_mixed", name: "Mixed forest", name_zh: "混合林", color: "#436d36" },
    { id: 4, key: "scrub", name: "Scrub & desert", name_zh: "灌叢與沙漠", color: "#b8a26a" },
    { id: 5, key: "grassland", name: "Grassland", name_zh: "草原", color: "#9fb35a" },
    { id: 6, key: "pasture", name: "Pasture & hay", name_zh: "牧場與乾草地", color: "#a8b862" },
    { id: 7, key: "cropland", name: "Cropland", name_zh: "耕地", color: "#c2b65c" },
    { id: 8, key: "wetland", name: "Wetland", name_zh: "濕地", color: "#4f7f68" },
    { id: 9, key: "urban", name: "Urban", name_zh: "城市", color: "#8c8780" },
    { id: 10, key: "barren", name: "Barren", name_zh: "裸地", color: "#b9ab94" },
    { id: 11, key: "ice", name: "Ice & snow", name_zh: "冰雪", color: "#e8eef2" },
  ],
};

// Cover ids (fixed by the data contract).
export const COVER = {
  NONE: 0, DECIDUOUS: 1, EVERGREEN: 2, MIXED: 3, SCRUB: 4, GRASS: 5, PASTURE: 6, CROP: 7, WETLAND: 8, URBAN: 9,
  BARREN: 10, ICE: 11,
};

// Merge the file's tables over the defaults (by id), so a missing colour or name never breaks rendering.
export function resolveTables(tables) {
  const out = {};
  for (const key of ["water", "relief", "cover"]) {
    const byId = new Map(DEFAULT_TABLES[key].map((t) => [t.id, { ...t }]));
    for (const t of tables?.[key] || []) {
      const base = { ...(byId.get(t.id) || {}) };
      // A file that renames an entry without supplying a Chinese name must not inherit the default's.
      if (t.name && t.name !== base.name && !t.name_zh) delete base.name_zh;
      if (t.rule && t.rule !== base.rule && !t.rule_zh) delete base.rule_zh;
      byId.set(t.id, { ...base, ...t });
    }
    out[key] = [...byId.values()].sort((a, b) => a.id - b.id);
  }
  return out;
}

// Elevation colour ramp for land without land-cover data (Canada, Mexico, v1 files).
const ELEV_STOPS = [
  [-100, "#5d8a39"], [250, "#7c9744"], [700, "#a39c58"], [1400, "#b09366"], [2200, "#9a8068"], [3000, "#8c8078"],
  [3800, "#d8dde0"],
].map(([e, c]) => [e, parseHex(c)]);

export function elevColor(elev) {
  if (elev <= ELEV_STOPS[0][0]) return ELEV_STOPS[0][1];
  for (let k = 1; k < ELEV_STOPS.length; k++) {
    const [e1, c1] = ELEV_STOPS[k];
    if (elev <= e1) {
      const [e0, c0] = ELEV_STOPS[k - 1];
      const t = (elev - e0) / (e1 - e0);
      return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
    }
  }
  return ELEV_STOPS[ELEV_STOPS.length - 1][1];
}

export const OCEAN_DEEP = parseHex("#0d2a47");
export const OCEAN_DEEP_CSS = "#0d2a47";
