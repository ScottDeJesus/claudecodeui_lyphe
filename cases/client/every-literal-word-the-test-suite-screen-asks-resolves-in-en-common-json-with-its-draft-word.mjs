// protects: src/modules/test-suite/, src/modules/i18n/locales/en/common.json
// writes: none
//
// THE TEST SUITE SCREEN SPEAKS THROUGH en/common.json (test-suite-screen phase 3: "draft (neutral, outline, locale key
// testSuite.word.draft, added to src/modules/i18n/locales/en/common.json's new testSuite block)"; "Each keeps reading the
// locale keys it reads today"). Every literal key a file of the folder asks — through t(), or held as a string in a map
// as WORD_KEYS and CURE_WORDS held theirs — resolves to a string or its _one/_other plural; testSuite.word.draft is a
// word; and the keys the three moved pieces read still stand. A key built at the call is not read here.

import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FOLDER = path.join(REPO, "src/modules/test-suite");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
async function source(rel) {
  try {
    return code(await readFile(path.join(REPO, rel), "utf8"));
  } catch {
    return null;
  }
}
async function onDisk(rel) {
  try {
    await stat(path.join(REPO, rel));
    return true;
  } catch {
    return false;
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
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

const at = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
const valueOf = (en, key) => ["", "_one", "_other"].map((s) => at(en, key + s)).find((v) => typeof v === "string");
const CALLED = /\bt\(\s*['"]([A-Za-z0-9_.-]+)['"]\s*[,)]/g;
const HELD = /['"]((?:testSuite|roadmap\.cases|kanban\.dashboard\.cases)\.[A-Za-z0-9_.]*[A-Za-z0-9_])['"]/g;
const KEPT = [
  "roadmap.cases.word.holding", "roadmap.cases.word.broken", "roadmap.cases.word.regressed", "roadmap.cases.word.notRun", "roadmap.cases.word.cantRun",
  "kanban.dashboard.cases.cure.none", "kanban.dashboard.cases.cure.walking", "kanban.dashboard.cases.cure.done", "kanban.dashboard.cases.cure.ruling",
  "kanban.dashboard.cases.cure.nothingChanged", "kanban.dashboard.cases.cure.blocked", "kanban.dashboard.cases.cure.stopped", "kanban.dashboard.cases.cure.gone",
  "kanban.dashboard.cases.cure.ended", "kanban.dashboard.cases.sentenceWhole", "kanban.dashboard.cases.sentenceLess",
];

runCase(async () => {
  let en;
  try {
    en = JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  } catch {
    return broken("en/common.json does not parse");
  }
  const files = (await filesUnder(FOLDER)).filter((f) => /\.(ts|tsx)$/.test(f));
  if (files.length === 0) return broken("src/modules/test-suite holds no .ts or .tsx file");
  const asked = new Map();
  for (const file of files) {
    const text = code(await readFile(file, "utf8"));
    for (const re of [CALLED, HELD]) for (const m of text.matchAll(re)) if (!asked.has(m[1])) asked.set(m[1], path.relative(FOLDER, file));
  }
  const wrong = [];
  for (const [k, f] of asked) if (valueOf(en, k) === undefined) wrong.push(k + " (" + f + ") is not in en/common.json");
  const draft = at(en, "testSuite.word.draft");
  if (typeof draft !== "string" || draft.trim() === "") wrong.push("testSuite.word.draft reads " + JSON.stringify(draft ?? null));
  if (![...asked.keys()].includes("testSuite.word.draft")) wrong.push("no file under src/modules/test-suite asks testSuite.word.draft");
  for (const k of KEPT) if (valueOf(en, k) === undefined) wrong.push("the moved pieces' " + k + " is gone from en/common.json");
  return verdict(wrong, asked.size + " literal keys asked under src/modules/test-suite, every one resolves; testSuite.word.draft reads " + JSON.stringify(draft) + "; the " + KEPT.length + " keys the moved pieces read still stand");
});
