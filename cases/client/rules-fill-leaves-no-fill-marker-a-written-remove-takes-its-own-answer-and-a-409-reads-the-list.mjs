// protects: src/modules/rules/WrittenRulesFace.tsx, src/modules/rules/DocstoreRulesFace.tsx, src/modules/rules/RemoveRuleDialog.tsx, src/modules/rules/hooks/useWrittenRules.ts, src/modules/rules/hooks/useRuleBody.ts, src/modules/i18n/locales/en/common.json
// writes: none
//
// The fill of the Rules place (rules-screen phase 5): Iris's FILL: markers are all filled; a written removal takes its own answer
// (the DELETE returns the shelf as it now stands) and a 409 reads the list again and says the rule had already changed; the DocStore
// face reads a row's body through api.rules.docstoreRow and retires through api.rules.retire. Read as text, the files of the module
// and the en words.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RULES = path.join(REPO, "src/modules/rules");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
async function source(rel) {
  try {
    return await readFile(path.join(REPO, rel), "utf8");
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
// The text inside the first { at or after from, braces matched.
function blockAt(text, from) {
  const open = text.indexOf("{", from);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return text.slice(open + 1);
}
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

function strings(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (value && typeof value === "object") for (const v of Object.values(value)) strings(v, out);
  return out;
}

runCase(async () => {
  const wrong = [];
  const files = (await filesUnder(RULES)).filter((f) => /\.(ts|tsx)$/.test(f));
  if (files.length === 0) return broken("src/modules/rules holds no source");
  const raw = {};
  for (const file of files) raw[path.relative(REPO, file)] = await readFile(file, "utf8");
  for (const [rel, text] of Object.entries(raw)) if (/\bFILL:/.test(text)) wrong.push(rel + " still holds a FILL: marker");
  const codeOf = Object.fromEntries(Object.entries(raw).map(([rel, text]) => [rel, code(text)]));
  const holding = (re) => Object.keys(codeOf).filter((rel) => re.test(codeOf[rel]));
  const removers = holding(/api\.rules\.removeWritten\s*\(/);
  if (removers.length === 0) wrong.push("nothing under src/modules/rules calls api.rules.removeWritten");
  for (const rel of removers) {
    const text = codeOf[rel];
    if (!/\b409\b|RULE_CHANGED/.test(text)) wrong.push(rel + " never tells a 409 from another refusal");
    if (!/\breload\s*\(/.test(text)) wrong.push(rel + " never reads the list again");
    if (!/\.source\b|\{\s*source\s*\}|takeSource\s*\(/.test(text)) wrong.push(rel + " never takes the answer's source");
  }
  if (holding(/api\.rules\.retire\s*\(/).length === 0) wrong.push("nothing under src/modules/rules calls api.rules.retire");
  if (holding(/api\.rules\.docstoreRow\s*\(/).length === 0) wrong.push("nothing under src/modules/rules calls api.rules.docstoreRow");
  let en = null;
  try {
    en = JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  } catch {
    wrong.push("en common.json does not parse");
  }
  if (en && !strings(en.rules).some((s) => /already changed/i.test(s))) wrong.push("no en rules.* sentence says the rule had already changed");
  return verdict(wrong, "no FILL: marker; removeWritten takes its own source and a 409 re-reads and says it had already changed; docstoreRow and retire are called");
});
