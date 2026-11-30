// protects: src/modules/arete/
// writes: none
//
// Won't do is a decision and never red (arete-station, phase 7, seam J's rules): a ticket Athena judged out is not a failure, so no
// line of src/modules/arete's code that names won't do (wont_do, wontDo, wont-do) pairs it with a danger, destructive, error, bad
// or red tone or class. At least one line names it: the station says the standing. Files are read as text, comments left out;
// nothing is imported or run.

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

const WONT = /wont[_-]?do|wontDo|won't do/i;
const RED = /['"](danger|destructive|error|bad|red|critical)['"]|\b(text|bg|border|ring)-(destructive|red-\d+|danger)\b/;

runCase(async () => {
  const dir = path.join(REPO, "src/modules/arete");
  const files = await filesUnder(dir);
  if (files.length === 0) return broken("src/modules/arete holds no .ts or .tsx file");
  const wrong = [];
  let named = 0;
  for (const file of files) {
    const rel = path.relative(dir, file);
    const lines = code(await readFile(file, "utf8")).split("\n");
    lines.forEach((line, i) => {
      if (!WONT.test(line)) return;
      named += 1;
      const red = RED.exec(line);
      if (red) wrong.push(rel + ":" + (i + 1) + " gives won't do the tone " + red[0]);
    });
  }
  if (named === 0) wrong.push("no line of src/modules/arete names won't do");
  return verdict(wrong, named + " lines name won't do; none gives it a red tone");
});
