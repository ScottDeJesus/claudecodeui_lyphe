// protects: src/modules/rules/index.ts, src/modules/rules/lazyRulesTab.ts, src/modules/rules/RulesPlace.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// The Rules place is a lazy pane with three kinds on the kit's underline Tabs (rules-screen phase 4, interface 6): the barrel
// exports RulesTab alone, from lazyRulesTab, which lazy-imports RulesPlace; RulesPlace draws <Tabs variant="underline" equal>
// with an ariaLabel that reads "Rule types", over the ids written, docstore and hooks in that order; it opens on written, keeps
// the tab last stood on in localStorage rules.tab, and mounts each face only while its own id is the active one. Read as text.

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

const FACES = [["written", "WrittenRulesFace"], ["docstore", "DocstoreRulesFace"], ["hooks", "HooksFace"]];

runCase(async () => {
  const wrong = [];
  const barrel = await source("src/modules/rules/index.ts");
  const lazy = await source("src/modules/rules/lazyRulesTab.ts");
  const place = await source("src/modules/rules/RulesPlace.tsx");
  const en = await english();
  if (barrel === null) return broken("src/modules/rules/index.ts is not on disk");
  if (lazy === null) return broken("src/modules/rules/lazyRulesTab.ts is not on disk");
  if (place === null) return broken("src/modules/rules/RulesPlace.tsx is not on disk");
  if (en === null) return broken("en/common.json does not parse");
  if (!/export\s*\{\s*RulesTab\s*\}\s*from\s*['"]@\/modules\/rules\/lazyRulesTab['"]/.test(barrel)) wrong.push("index.ts does not export RulesTab from lazyRulesTab");
  if (/RulesPlace/.test(barrel)) wrong.push("index.ts names RulesPlace, pulling the pane into the first load");
  if (!/lazy\(\s*\(\)\s*=>\s*import\(\s*['"]@\/modules\/rules\/RulesPlace['"]\s*\)/.test(lazy)) wrong.push("lazyRulesTab.ts does not lazy-import RulesPlace");
  const tag = /<Tabs\b[\s\S]*?\/>/.exec(place);
  if (!tag) wrong.push("RulesPlace draws no <Tabs />");
  else {
    if (!/variant=(["']underline["']|\{\s*["']underline["']\s*\})/.test(tag[0])) wrong.push("the Tabs are not variant underline");
    if (!/\bequal\b(?!\s*=\s*\{\s*false)/.test(tag[0])) wrong.push("the Tabs are not equal");
    const label = /ariaLabel=(?:"([^"]+)"|\{\s*t\(\s*['"]([^'"]+)['"]\s*\)\s*\})/.exec(tag[0]);
    const said = label ? (label[1] ?? valueOf(en, label[2])) : undefined;
    if (said !== "Rule types") wrong.push("the Tabs' ariaLabel reads " + JSON.stringify(said ?? null) + ", not \"Rule types\"");
  }
  const pos = FACES.map(([id]) => place.search(new RegExp("['\"]" + id + "['\"]")));
  if (pos.some((p) => p < 0) || !(pos[0] < pos[1] && pos[1] < pos[2])) wrong.push("the ids written, docstore, hooks do not stand in that order");
  if (!/['"]rules\.tab['"]/.test(place)) wrong.push("RulesPlace names no rules.tab key");
  if (!/localStorage\.getItem\(/.test(place) || !/localStorage\.setItem\(/.test(place)) wrong.push("RulesPlace does not both read and keep the tab in localStorage");
  if (!/(\?\?|return|:|\|\|)\s*['"]written['"]/.test(place)) wrong.push("RulesPlace never falls back to written");
  for (const [id, comp] of FACES) {
    const count = (place.match(new RegExp("<" + comp + "\\b", "g")) ?? []).length;
    if (count !== 1) wrong.push(comp + " is drawn " + count + " times");
    if (!new RegExp("===\\s*['\"]" + id + "['\"]\\s*(&&|\\?)\\s*\\(?\\s*<" + comp + "\\b").test(place)) wrong.push(comp + " is not mounted only under its own id " + id);
  }
  return verdict(wrong, "RulesTab is the lazy RulesPlace; underline equal Tabs labelled Rule types over written, docstore, hooks; opens on written, kept in rules.tab, one face mounted at a time");
});
