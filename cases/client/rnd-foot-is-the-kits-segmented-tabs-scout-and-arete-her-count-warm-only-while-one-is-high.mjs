// protects: src/modules/rnd/RndFoot.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// The R&D place's foot is the Bugs view's foot without the docked instrument (arete-station, phase 7, seam I): the kit's Tabs,
// variant segmented as BugFoot's, two faces, scout and arete; Arete's tab wears the count of her open suggestions and an attention
// word (warm only while one is high, said in words so colour is never the whole signal). The foot draws no raw control. Its words
// are rnd.faces.* strings in en/common.json. Files are read as text, comments left out; nothing is imported or run.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
async function source(rel) {
  try {
    return code(await readFile(path.join(REPO, rel), "utf8"));
  } catch {
    return null;
  }
}
async function filesUnder(dir) {
  const out = [];
  let ents;
  try {
    ents = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of ents) {
    if (ent.name === "node_modules" || ent.name === "story") continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...(await filesUnder(full)));
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(full);
  }
  return out;
}
async function english() {
  try {
    return JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  } catch {
    return null;
  }
}
const at = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
const resolves = (en, key) => ["", "_one", "_other"].some((s) => typeof at(en, key + s) === "string");
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

runCase(async () => {
  const foot = await source("src/modules/rnd/RndFoot.tsx");
  if (foot === null) return broken("src/modules/rnd/RndFoot.tsx is not on disk");
  const wrong = [];
  if (!/import\s*\{[^}]*\bTabs\b[^}]*\}\s*from\s*['"]@\/shared\/ui['"]/.test(foot)) wrong.push("RndFoot.tsx takes no Tabs from @/shared/ui");
  const start = foot.indexOf("<Tabs");
  if (start < 0) wrong.push("RndFoot.tsx draws no <Tabs>");
  else {
    const block = foot.slice(start, start + 2000);
    if (!/variant=["']segmented["']/.test(block)) wrong.push("the foot's Tabs is not variant segmented");
    const ids = [...block.matchAll(/\bid:\s*['"]([a-z]+)['"]/g)].map((m) => m[1]);
    if (ids.join(",") !== "scout,arete,housekeeping") wrong.push("the foot's faces are [" + ids.join(", ") + "], not scout, arete then housekeeping");
    const a = block.search(/\bid:\s*['"]arete['"]/);
    if (a >= 0) {
      const tab = block.slice(a, block.indexOf("]", a) < 0 ? undefined : block.indexOf("]", a));
      if (!/\bcount\s*:/.test(tab)) wrong.push("Arete's tab wears no count");
      if (!/\battention\s*:/.test(tab)) wrong.push("Arete's tab carries no attention word for a high suggestion");
    }
  }
  if (/<(button|input|select|textarea|svg)\b/.test(foot)) wrong.push("RndFoot.tsx draws a raw control");
  if (!/export\s+type\s+RndFace\s*=\s*['"]scout['"]\s*\|\s*['"]arete['"]\s*\|\s*['"]housekeeping['"]\s*;/.test(foot)) wrong.push("RndFace is not 'scout' | 'arete' | 'housekeeping'");
  const en = await english();
  if (en === null) wrong.push("en/common.json does not parse");
  else for (const key of ["rnd.faces.label", "rnd.faces.scout", "rnd.faces.arete", "rnd.faces.housekeeping", "rnd.faces.highSuggested"]) if (!resolves(en, key)) wrong.push(key + " is not in en/common.json");
  return verdict(wrong, "the foot is the kit's segmented Tabs, scout, arete then housekeeping, Arete's tab with count and attention, no raw control; rnd.faces words resolve in en");
});
