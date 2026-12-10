// protects: src/modules/proving-views/bulletin-compare/, src/modules/i18n/locales/en/common.json
// writes: none
// Starting from state.js's FIELD_ROWS -> the Bulletin compare entry side is written -> one file of the view names the
// fifteen keys in the page's order and en carries the fifteen labels under cerberus.provingViews.bulletinCompare.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const FACE = path.join(ROOT, "src/modules/proving-views");
const FOLDER = path.join(FACE, "bulletin-compare");
const LOCALES = path.join(ROOT, "src/modules/i18n/locales");
const filesUnder = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String) : [])
  .filter((f) => /\.(tsx?|mjs)$/.test(f)).map((f) => path.join(dir, f));
const flat = (node, at, into) => {
  if (typeof node === "string") { into.set(at, node); return into; }
  if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) flat(v, at ? at + "." + k : k, into);
  return into;
};
const bulletinBooks = () => fs.readdirSync(LOCALES).map((l) => [l, path.join(LOCALES, l, "common.json")])
  .filter(([, f]) => fs.existsSync(f)).map(([l, f]) => [l, JSON.parse(fs.readFileSync(f, "utf8"))])
  .filter(([, j]) => j.cerberus && j.cerberus.bulletins);
const provingWords = (j) => flat(j.cerberus && j.cerberus.provingViews, "", new Map());
const codeOf = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const KEYS = ["subject", "stage", "deadline_type", "trigger_event", "notification_window_hours", "window_time_basis", "is_cadence",
  "cadence_period", "threshold_value", "threshold_unit", "requires_pre_approval", "loss_types", "scope_predicate", "confidence", "source_page"];
const LABELS = ["Subject", "Stage", "Deadline type", "Trigger event", "Window (hrs)", "Window basis", "Cadence?", "Cadence period",
  "Threshold", "Threshold unit", "Pre-approval?", "Loss types", "Scope predicate", "Confidence", "Source page"];
const quotedAt = (text, key, from) => {
  const re = new RegExp("['\"]" + key + "['\"]", "g");
  re.lastIndex = from;
  const m = re.exec(text);
  return m ? m.index : -1;
};

runCase(async () => {
  const files = filesUnder(FOLDER).concat(filesUnder(path.join(FACE, "utils")), filesUnder(path.join(FACE, "hooks")));
  if (files.length === 0) return broken("no source under src/modules/proving-views/bulletin-compare/");
  let home = null;
  let best = [null, KEYS.length + 1, []];
  for (const f of files) {
    const text = codeOf(fs.readFileSync(f, "utf8"));
    const missing = KEYS.filter((k) => quotedAt(text, k, 0) < 0);
    if (missing.length < best[1]) best = [f, missing.length, missing];
    if (missing.length > 0) continue;
    let at = 0;
    let ordered = true;
    for (const k of KEYS) { const i = quotedAt(text, k, at); if (i < 0) { ordered = false; break; } at = i + 1; }
    if (ordered) { home = f; break; }
  }
  if (home === null) {
    if (best[0] && best[1] === 0) return broken(path.relative(ROOT, best[0]) + " names the fifteen keys out of the page's order");
    return broken("no file names the fifteen FIELD_ROWS keys" + (best[0] ? "; nearest " + path.relative(ROOT, best[0]) + " lacks " + best[2].join(", ") : ""));
  }
  const en = bulletinBooks().find(([l]) => l === "en");
  if (!en) return broken("en carries no cerberus.bulletins");
  const words = flat(en[1].cerberus.provingViews && en[1].cerberus.provingViews.bulletinCompare, "", new Map());
  const values = new Set([...words.values()].map((v) => v.trim()));
  const unsaid = LABELS.filter((l) => !values.has(l));
  if (unsaid.length) return broken("en cerberus.provingViews.bulletinCompare lacks the label(s) " + unsaid.join(", "));
  return held(path.relative(ROOT, home) + " names the fifteen keys in the page's order; en says the fifteen labels");
});
