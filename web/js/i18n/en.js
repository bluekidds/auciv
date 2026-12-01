// English dictionary. Strings live in parts/*.js as { key: [english, 繁體中文] } pairs so both languages sit side by side.
import { addStrings } from "../i18n.js";
import { PARTS } from "./parts/all.js";

const dict = {};
for (const part of PARTS) for (const [k, v] of Object.entries(part)) if (v[0] != null) dict[k] = v[0];
addStrings("en", dict);
