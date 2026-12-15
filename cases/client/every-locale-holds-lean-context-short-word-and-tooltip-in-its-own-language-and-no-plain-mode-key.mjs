// protects: src/modules/i18n/locales/
// writes: none
//
// Lean's words in every language (lean-context-mode, phase 4: "Every one of the 11 chat.json files ... trades input.plainMode
// and input.plainModeTooltip for input.leanContext, input.leanContextShort and input.leanContextTooltip in its own language").
// Every locale folder's chat.json holds the three, the short word shorter than the long one (it is the phone's word), and
// neither Plain key; en reads "Lean context" and "Lean", and its tooltip says earlier turns' tool output is kept out of the
// local model's context and read back by key; no other locale's tooltip is en's English. The files are parsed, nothing run.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(REPO, "src/modules/i18n/locales");
const ELEVEN = ["de", "en", "es", "fr", "it", "ja", "ko", "ru", "tr", "zh-CN", "zh-TW"];
const LEAN = ["leanContext", "leanContextShort", "leanContextTooltip"];
const PLAIN = ["plainMode", "plainModeTooltip"];
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

runCase(async () => {
  let locales;
  try {
    locales = (await readdir(DIR, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return broken("src/modules/i18n/locales is not on disk");
  }
  const wrong = [];
  for (const loc of ELEVEN) if (!locales.includes(loc)) wrong.push("no " + loc + " locale folder");
  const input = {};
  for (const loc of locales) {
    let json;
    try {
      json = JSON.parse(await readFile(path.join(DIR, loc, "chat.json"), "utf8"));
    } catch {
      wrong.push(loc + "/chat.json is missing or does not parse");
      continue;
    }
    const words = json && typeof json.input === "object" && json.input !== null ? json.input : {};
    input[loc] = words;
    for (const k of LEAN) if (typeof words[k] !== "string" || !words[k].trim()) wrong.push(loc + " lacks input." + k);
    for (const k of PLAIN) if (k in words) wrong.push(loc + " still holds input." + k);
    if (typeof words.leanContext === "string" && typeof words.leanContextShort === "string" && [...words.leanContextShort].length >= [...words.leanContext].length) wrong.push(loc + "'s input.leanContextShort is not shorter than its input.leanContext");
  }
  const en = input.en || {};
  if (en.leanContext !== "Lean context") wrong.push("en's input.leanContext reads " + JSON.stringify(en.leanContext) + ", not \"Lean context\"");
  if (en.leanContextShort !== "Lean") wrong.push("en's input.leanContextShort reads " + JSON.stringify(en.leanContextShort) + ", not \"Lean\"");
  const tip = String(en.leanContextTooltip || "");
  for (const [word, re] of [["earlier turns", /earlier turns/i], ["tool output", /tool output/i], ["the local model", /local model/i], ["a key", /\bkey\b/i]]) if (!re.test(tip)) wrong.push("en's tooltip does not name " + word);
  for (const loc of Object.keys(input)) if (loc !== "en" && tip && input[loc].leanContextTooltip === tip) wrong.push(loc + "'s tooltip is en's English");
  return verdict(wrong, Object.keys(input).length + " locales hold the three Lean words, the short one shorter, no Plain key; en reads Lean context / Lean with the tooltip's four facts; no tooltip left in English");
});