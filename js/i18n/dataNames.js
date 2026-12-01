// Fallback Traditional Chinese names for the standard data keys, filled in ONLY when the data file carries no
// *_zh field of its own (the pipeline adds `name_zh` / `label_zh` / `description_zh`; those always win).
// Call applyZhDefaults({nation, lenses, resources}) once after loading.
import { isZh } from "../i18n.js";

const YIELDS = {
  food: ["糧食", "從事農、林、漁、牧業的勞動者，依居住地計算。"],
  production: ["生產", "從事製造、營造與採礦的勞動者，依居住地計算。"],
  gold: ["黃金", "每年的國內生產毛額（GDP，當期價格），依工作所在地計算。"],
  science: ["科學", "從事專業、科學與技術服務及資訊業的勞動者，依居住地計算。"],
  culture: ["文化", "從事藝術、娛樂與休閒業的勞動者，依居住地計算。"],
};
const INDUSTRIES = {
  agriculture: "農、林、漁、牧業", mining: "採礦與採石、石油與天然氣", construction: "營造業", manufacturing: "製造業",
  wholesale: "批發業", retail: "零售業", transportation: "運輸與倉儲業", utilities: "公用事業", information: "資訊業",
  finance: "金融與保險業", real_estate: "不動產業", professional: "專業、科學與技術服務業", management: "企業管理",
  admin: "行政與廢棄物服務業", education: "教育服務業", health: "醫療保健與社會救助", arts: "藝術、娛樂與休閒業",
  accommodation: "住宿與餐飲業", other: "其他服務業", public_admin: "公共行政", government: "政府與政府事業",
};
const GROUPS = { people: "人口", prosperity: "繁榮", knowledge: "知識", life: "日常生活", faith: "信仰", hazards: "災害", land: "土地" };
const LENSES = {
  density: "人口", income: "收入", home: "房價", poverty: "貧窮", age: "年齡中位數", foreign_born: "海外出生", bachelors: "學位",
  broadband: "寬頻", commute: "通勤", homeownership: "自有住宅", uninsured: "無保險", forest: "森林", farmland: "農地",
  developed: "已開發", faith: "信仰", faith_tradition: "最大信仰傳統", amenities: "福祉", disasters: "災害", veterans: "退伍軍人",
};
const RESOURCES = {
  nuclear: "核能電廠", hydro: "水力發電壩", coal_mine: "煤礦", gold: "金礦", copper: "銅礦", iron: "鐵礦", silver: "銀礦",
  platinum: "鉑族金屬礦", molybdenum: "鉬礦", lead_zinc: "鉛鋅礦", rare_earths: "稀土礦", uranium: "鈾礦／選礦廠",
  coal_plant: "燃煤電廠", gas_plant: "燃氣電廠", geothermal: "地熱田", pumped_storage: "抽水蓄能水力", wind: "風力發電場",
  solar: "太陽能發電場", battery: "電池儲能", oil: "石油（頁岩區）", gas: "天然氣（頁岩區）",
};

const fill = (obj, field, value) => {
  if (obj && value && obj[`${field}_zh`] == null) obj[`${field}_zh`] = value;
};

export function applyZhDefaults({ nation, lenses, resources } = {}) {
  if (!isZh()) return;
  for (const y of nation?.yields || []) {
    fill(y, "label", YIELDS[y.key]?.[0]);
    fill(y, "description", YIELDS[y.key]?.[1]);
  }
  for (const map of ["industries", "gdp_industries"]) {
    const src = nation?.[map];
    if (!src) continue;
    const z = (nation[`${map}_zh`] ||= {});
    for (const k of Object.keys(src)) if (z[k] == null && INDUSTRIES[k]) z[k] = INDUSTRIES[k];
  }
  for (const g of lenses?.groups || []) fill(g, "name", GROUPS[g.id]);
  for (const l of lenses?.lenses || []) fill(l, "name", LENSES[l.id]);
  for (const r of resources?.types || []) fill(r, "name", RESOURCES[r.id]);
}
