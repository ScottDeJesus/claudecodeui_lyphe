// protects: src/modules/rnd/lazyRndTab.ts, src/modules/rnd/RndPlace.tsx, src/modules/arete/index.ts
// writes: none
//
// The R&D place has two faces (arete-station, phase 7, seam I): the rnd tab's one lazy door loads RndPlace, the place's root, never
// RndPanel. RndPlace draws RndPanel as Scout's face (wrapped, never entered), Arete's station through the arete barrel's lazy
// import inside Suspense (her chunk loads the first time her face is turned to), and RndFoot below; the face he stood on is read
// from and written to localStorage under rnd.face. No file outside src/modules/arete imports past its barrel, so her station
// stays a chunk of its own. Files are read as text, comments left out; nothing is imported or run.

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
  const door = await source("src/modules/rnd/lazyRndTab.ts");
  if (door === null) return broken("src/modules/rnd/lazyRndTab.ts is not on disk");
  const place = await source("src/modules/rnd/RndPlace.tsx");
  const barrel = await source("src/modules/arete/index.ts");
  const wrong = [];
  if (!/import\(\s*['"]@\/modules\/rnd\/RndPlace['"]\s*\)/.test(door) || !/\bm\.RndPlace\b/.test(door)) wrong.push("lazyRndTab.ts does not load RndPlace");
  if (/RndPanel/.test(door)) wrong.push("lazyRndTab.ts still names RndPanel");
  if (place === null) wrong.push("src/modules/rnd/RndPlace.tsx is not on disk");
  else {
    if (!/import\s*\{[^}]*\bRndPanel\b[^}]*\}\s*from\s*['"]@\/modules\/rnd\/RndPanel['"]/.test(place) || !/<RndPanel\b/.test(place)) wrong.push("RndPlace.tsx does not draw RndPanel");
    if (!/import\s*\{[^}]*\bAreteStation\b[^}]*\}\s*from\s*['"]@\/modules\/arete['"]/.test(place)) wrong.push("RndPlace.tsx does not take AreteStation from the arete barrel");
    if (!/<Suspense\b[\s\S]*<AreteStation\b[\s\S]*<\/Suspense>/.test(place)) wrong.push("RndPlace.tsx does not draw AreteStation inside Suspense");
    if (!/<RndFoot\b/.test(place)) wrong.push("RndPlace.tsx does not draw RndFoot");
    if (!/['"]rnd\.face['"]/.test(place)) wrong.push("RndPlace.tsx names no rnd.face key");
    if (!/localStorage\.getItem\(/.test(place) || !/localStorage\.setItem\(/.test(place)) wrong.push("RndPlace.tsx does not both read and write the kept face in localStorage");
  }
  if (barrel === null) wrong.push("src/modules/arete/index.ts is not on disk");
  else if (!/lazy\(\s*\(\)\s*=>\s*import\(\s*['"]@\/modules\/arete\/AreteStation['"]\s*\)/.test(barrel)) wrong.push("the arete barrel does not load AreteStation lazily");
  const arete = path.join(REPO, "src/modules/arete") + path.sep;
  let scanned = 0;
  for (const file of await filesUnder(path.join(REPO, "src"))) {
    if (file.startsWith(arete)) continue;
    scanned += 1;
    const text = code(await readFile(file, "utf8"));
    if (/(from\s+|import\(\s*)['"]@\/modules\/arete\//.test(text)) wrong.push(path.relative(REPO, file) + " imports past the arete barrel");
  }
  return verdict(wrong, "the door loads RndPlace; Scout is RndPanel, Arete the barrel's lazy station in Suspense, RndFoot below, rnd.face read and written; " + scanned + " files outside arete stay at its barrel");
});
