// protects: src/modules/arete/AreteSettingsSheet.tsx, src/modules/i18n/locales/en/common.json
// writes: none
// THE SHEET HOLDS WHAT THE HOUSEKEEPING LINE TAKES AND LEAVES (housekeeping-tab, phase 6, seam J): the settings sheet takes the line and
// carries two list fields, include (the files it takes) and exclude (the files it leaves), and en common.json holds the exclude field's
// words under housekeeping.* or arete.*. The sheet stays the kit's Sheet (the composes case judges that). Files are read as text,
// comments left out; nothing is imported or run.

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
function leaves(o, prefix, out) {
  for (const [k, v] of Object.entries(o || {})) {
    if (v && typeof v === "object") leaves(v, prefix + k + ".", out);
    else if (typeof v === "string") out.push([prefix + k, v]);
  }
  return out;
}
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

runCase(async () => {
  const sheet = await source("src/modules/arete/AreteSettingsSheet.tsx");
  if (sheet === null) return broken("src/modules/arete/AreteSettingsSheet.tsx is not on disk");
  const wrong = [];
  if (!/\bline\b/.test(sheet)) wrong.push("the sheet takes no line");
  if (!/\binclude\b/.test(sheet)) wrong.push("the sheet carries no include field");
  if (!/\bexclude\b/.test(sheet)) wrong.push("the sheet carries no exclude field");
  const en = await english();
  if (en === null) return verdict(["src/modules/i18n/locales/en/common.json does not parse", ...wrong], "");
  const words = [...leaves(en.arete, "arete.", []), ...leaves(en.housekeeping, "housekeeping.", [])];
  if (!words.some(([k]) => /exclude/i.test(k))) wrong.push("en common.json holds no words for the exclude field under arete.* or housekeeping.*");
  return verdict(wrong, "the sheet takes the line and carries include and exclude, and the exclude field's words stand in en common.json");
});
