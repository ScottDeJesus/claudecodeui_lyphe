// protects: src/modules/proving-views/bulletin-compare, src/modules/i18n/locales/en/common.json
// writes: none
// The Bulletin compare screens and en/common.json as they stand -> every cerberus.provingViews.bulletinCompare key the screens ask through W + '...' or whole is looked up -> each resolves to a word (or its plural forms); entry.fields holds the fifteen FIELD_ROWS keys, verdict.label the five known verdicts, verdict.standing strict, settled, stopped and none; and every file asking through W sets W to 'cerberus.provingViews.bulletinCompare.'.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const raw = (p) => { try { return fs.readFileSync(path.join(ROOT, p), "utf8"); } catch { return null; } };
const codeOf = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const DIR = "src/modules/proving-views/bulletin-compare";
const WORDS = "src/modules/i18n/locales/en/common.json";
const BASE = "cerberus.provingViews.bulletinCompare.";
const NEED = {
  "entry.fields.": ["subject", "stage", "deadline_type", "trigger_event", "notification_window_hours", "window_time_basis", "is_cadence", "cadence_period", "threshold_value", "threshold_unit", "requires_pre_approval", "loss_types", "scope_predicate", "confidence", "source_page"],
  "verdict.label.": ["confirmed", "corrected", "duplicate", "not_on_page", "unsettled"],
  "verdict.standing.": ["strict", "settled", "stopped", "none"],
};
const get = (o, k) => k.split(".").reduce((x, p) => (x && typeof x === "object" ? x[p] : undefined), o);

runCase(async () => {
  let files;
  try { files = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => /\.tsx?$/.test(f)); } catch { return broken(DIR + " is not on disk"); }
  let root;
  try { root = get(JSON.parse(raw(WORDS) ?? "null"), BASE.slice(0, -1)); } catch (error) { return broken("en/common.json does not parse: " + error.message); }
  if (!root || typeof root !== "object") return broken("en/common.json has no " + BASE.slice(0, -1));
  const asked = new Set();
  const wrong = [];
  for (const f of files) {
    const c = codeOf(raw(DIR + "/" + f) ?? "");
    if (/\bW \+ '/.test(c)) {
      const w = c.match(/const W\s*=\s*'([^']*)'/);
      if (!w || w[1] !== BASE) wrong.push(f + " sets W to " + (w ? w[1] : "nothing"));
    }
    for (const m of c.matchAll(/\bW \+ '([\w.]+)'/g)) asked.add(m[1]);
    for (const m of c.matchAll(/\bt\('cerberus\.provingViews\.bulletinCompare\.([\w.]+)'/g)) asked.add(m[1]);
  }
  for (const prefix of Object.keys(NEED)) if (!asked.has(prefix)) wrong.push("no screen asks " + BASE + prefix + "*");
  for (const k of asked) {
    if (k.endsWith(".")) {
      const group = get(root, k.slice(0, -1));
      if (!group || typeof group !== "object") { wrong.push(BASE + k + "* is no word group"); continue; }
      for (const child of NEED[k] ?? []) if (typeof group[child] !== "string" || !group[child].trim()) wrong.push(BASE + k + child + " has no word");
      continue;
    }
    const parts = k.split(".");
    const leaf = parts.pop();
    const parent = parts.length ? get(root, parts.join(".")) : root;
    const ok = parent && (typeof parent[leaf] === "string" || typeof parent[leaf + "_other"] === "string");
    if (!ok) wrong.push(BASE + k + " resolves to nothing");
  }
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held(asked.size + " keys asked, each resolves; fifteen fields, five verdicts and four standings worded");
});
