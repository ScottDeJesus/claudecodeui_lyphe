// protects: src/modules/arete/, src/modules/rnd/RndPlace.tsx, src/modules/rnd/RndFoot.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// The station and the place's faces speak through t() by key (arete-station, phase 7; words under rnd.faces and arete in
// en/common.json): every literal key they ask resolves to a string in en/common.json, or to its _one/_other plural, so no screen
// shows a raw key. A key built at the call (a concatenation) is not read here. Files are read as text, comments left out; nothing
// is imported or run.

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

const KEY = /\bt\(\s*['"]([A-Za-z0-9_.-]+)['"]\s*[,)]/g;

runCase(async () => {
  const en = await english();
  if (en === null) return broken("en/common.json does not parse");
  const files = await filesUnder(path.join(REPO, "src/modules/arete"));
  for (const rel of ["src/modules/rnd/RndPlace.tsx", "src/modules/rnd/RndFoot.tsx"]) files.push(path.join(REPO, rel));
  const asked = new Map();
  for (const file of files) {
    let text;
    try {
      text = code(await readFile(file, "utf8"));
    } catch {
      return broken(path.relative(REPO, file) + " is not on disk");
    }
    for (const m of text.matchAll(KEY)) if (!asked.has(m[1])) asked.set(m[1], path.relative(REPO, file));
  }
  if (![...asked.keys()].some((k) => k.startsWith("arete."))) return broken("no arete.* key is asked (" + asked.size + " keys in all)");
  const missing = [...asked].filter(([k]) => !resolves(en, k)).map(([k, f]) => k + " (" + path.basename(f) + ")");
  return verdict(missing.map((m) => m + " is not in en/common.json"), asked.size + " literal keys asked, every one resolves in en/common.json");
});
