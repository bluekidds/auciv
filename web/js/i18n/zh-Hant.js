// Traditional Chinese (Taiwan usage) dictionary, built from the same parts as en.js.
import { addStrings } from "../i18n.js";
import { PARTS } from "./parts/all.js";
import { addPhrases } from "./phrases.js";
import phrasesZh from "./parts/phrases-zh.js";

const dict = {};
for (const part of PARTS) for (const [k, v] of Object.entries(part)) if (v[1] != null) dict[k] = v[1];
addStrings("zh-Hant", dict);
addPhrases("zh-Hant", phrasesZh);
