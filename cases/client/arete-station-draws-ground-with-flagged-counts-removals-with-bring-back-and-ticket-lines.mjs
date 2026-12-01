// protects: src/modules/arete/, src/modules/i18n/locales/en/common.json
// writes: none
// THE STATION DRAWS WHAT THE PICTURE HOLDS (housekeeping-tab, phase 6, seam J): AreteRows exports GroundRow again (taken back from
// CloudCLI's history) and it shows the row's flagged count; the station draws it only where ground holds rows and still draws the
// expense list's ExpenseRow; it reads the picture's removed (Removed without a card, grouped by run, each row a Bring back press) and a
// ticket's lines and struck. The three phrases stand in en common.json under arete.* or housekeeping.* and the module asks for each
// (as the whole key or its tail, so a line-picking helper counts). Files are read as text, comments left out; nothing is imported or run.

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

const PHRASES = ["Where she left off", "Removed without a card", "Bring back"];
const norm = (s) => s.trim().replace(/[.:]+$/, "").toLowerCase();

runCase(async () => {
  const files = await filesUnder(path.join(REPO, "src/modules/arete"));
  if (files.length === 0) return broken("src/modules/arete holds no .ts or .tsx file");
  const texts = {};
  for (const file of files) texts[path.relative(path.join(REPO, "src/modules/arete"), file)] = code(await readFile(file, "utf8"));
  const wrong = [];
  const rowsAt = Object.entries(texts).find(([, t]) => /export\s+function\s+GroundRow\b/.test(t));
  if (!rowsAt) wrong.push("no file under src/modules/arete exports GroundRow");
  else {
    const from = rowsAt[1].search(/export\s+function\s+GroundRow\b/);
    const after = rowsAt[1].slice(from + 10);
    const next = after.search(/\nexport\s/);
    const body = next < 0 ? after : after.slice(0, next);
    if (!/\bflagged\b/.test(body)) wrong.push(rowsAt[0] + "'s GroundRow shows no flagged count");
  }
  const drawsGround = Object.entries(texts).filter(([, t]) => /<GroundRow\b/.test(t));
  if (drawsGround.length === 0) wrong.push("no file draws <GroundRow>");
  else if (!drawsGround.some(([, t]) => /\bground\.(length|some\()/.test(t))) wrong.push(drawsGround.map(([f]) => f).join(", ") + " draws GroundRow with no guard on ground holding rows");
  const all = Object.values(texts).join("\n");
  if (!/<ExpenseRow\b/.test(all)) wrong.push("the expense list's ExpenseRow is no longer drawn");
  if (!/\.removed\b/.test(all)) wrong.push("no file reads the picture's removed");
  if (!/\.struck\b/.test(all) || !/\.lines\b/.test(all)) wrong.push("no file reads a ticket's lines and struck");
  const en = await english();
  if (en === null) return verdict(["src/modules/i18n/locales/en/common.json does not parse", ...wrong], "");
  const words = [...leaves(en.arete, "arete.", []), ...leaves(en.housekeeping, "housekeeping.", [])];
  const used = [...all.matchAll(/['"]([\w.-]*\.[\w.-]*)['"]/g)].map((m) => m[1].replace(/^\./, "")).filter((s) => s.length > 0);
  for (const phrase of PHRASES) {
    const keys = words.filter(([, v]) => norm(v) === norm(phrase)).map(([k]) => k.replace(/_(one|other)$/, ""));
    if (keys.length === 0) { wrong.push("en common.json says no '" + phrase + "' under arete.* or housekeeping.*"); continue; }
    if (!keys.some((k) => used.some((s) => s === k || k.endsWith("." + s)))) wrong.push("no file under src/modules/arete asks for '" + phrase + "' (" + keys.join(", ") + ")");
  }
  return verdict(wrong, "GroundRow shows flagged and is drawn only where ground holds rows; ExpenseRow, removed, lines and struck are read; the three phrases stand and are asked for");
});
