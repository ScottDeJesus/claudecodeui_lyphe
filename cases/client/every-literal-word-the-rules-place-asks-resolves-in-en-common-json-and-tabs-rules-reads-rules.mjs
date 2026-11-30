// protects: src/modules/rules/, src/modules/i18n/locales/en/common.json
// writes: none
//
// The Rules place speaks through t() by key, its words in en/common.json alone (rules-screen phase 4: "tabs.rules and a rules
// block in src/modules/i18n/locales/en/common.json only; the other locales fall back to English"). Every literal key a file under
// src/modules/rules asks resolves to a string or its _one/_other plural, tabs.rules reads Rules, and the rules block holds the
// three sources' names: Global instructions, Session rules, Session requirements. A key built at the call is not read here.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RULES = path.join(REPO, "src/modules/rules");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
async function source(rel) {
  try {
    return code(await readFile(path.join(REPO, rel), "utf8"));
  } catch {
    return null;
  }
}
async function english() {
  try {
    return JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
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
    else out.push(full);
  }
  return out;
}
const at = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
const valueOf = (en, key) => ["", "_one", "_other"].map((s) => at(en, key + s)).find((v) => typeof v === "string");
const KEY = /\bt\(\s*['"]([A-Za-z0-9_.-]+)['"]\s*[,)]/g;
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

const SOURCES = ["Global instructions", "Session rules", "Session requirements"];

function strings(o, out = []) {
  if (typeof o === "string") out.push(o);
  else if (o && typeof o === "object") for (const v of Object.values(o)) strings(v, out);
  return out;
}

runCase(async () => {
  const en = await english();
  if (en === null) return broken("en/common.json does not parse");
  const files = (await filesUnder(RULES)).filter((f) => /\.(ts|tsx)$/.test(f));
  if (files.length === 0) return broken("src/modules/rules holds no .ts or .tsx file");
  const asked = new Map();
  for (const file of files) {
    const text = code(await readFile(file, "utf8"));
    for (const m of text.matchAll(KEY)) if (!asked.has(m[1])) asked.set(m[1], path.basename(file));
  }
  const wrong = [];
  if (![...asked.keys()].some((k) => k.startsWith("rules."))) wrong.push("no rules.* key is asked (" + asked.size + " keys in all)");
  for (const [k, f] of asked) if (valueOf(en, k) === undefined) wrong.push(k + " (" + f + ") is not in en/common.json");
  if (at(en, "tabs.rules") !== "Rules") wrong.push("tabs.rules reads " + JSON.stringify(at(en, "tabs.rules") ?? null));
  const block = en.rules;
  if (!block || typeof block !== "object") wrong.push("en/common.json holds no rules block");
  else {
    const said = new Set(strings(block));
    for (const name of SOURCES) if (!said.has(name)) wrong.push("the rules block never says " + name);
  }
  return verdict(wrong, asked.size + " literal keys asked, every one resolves in en/common.json; tabs.rules reads Rules; the three source names stand in the rules block");
});
