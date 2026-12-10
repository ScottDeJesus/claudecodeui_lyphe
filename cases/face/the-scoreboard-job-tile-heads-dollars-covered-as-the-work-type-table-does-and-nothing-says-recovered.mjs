// protects: src/modules/proving-views/shadow-scoreboard/, src/modules/proving-views/utils/, src/modules/i18n/locales/en/common.json
// writes: none
// Starting from the standalone page's job tile worded Dollars recovered for dollars_covered -> the Shadow scoreboard
// view draws that job and the by-work-type table -> the job tile and the table's column are headed by one key,
// cerberus.provingViews.shadowScoreboard.workTypes.columns.dollars, which en words; neither the view's code (comments
// aside) nor any string under en's cerberus.provingViews.shadowScoreboard says recovered; and once a scoreboard model
// stands in src/modules/proving-views/utils/, the view's code or that model names dollars_covered.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const FACE = path.join(ROOT, "src/modules/proving-views");
const FOLDER = path.join(FACE, "shadow-scoreboard");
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
const scoreboardWords = (j) => flat(j.cerberus && j.cerberus.provingViews && j.cerberus.provingViews.shadowScoreboard, "", new Map());

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const AS_COLUMN = /label:\s*t\(\s*['"]cerberus\.provingViews\.shadowScoreboard\.workTypes\.columns\.dollars['"]/;
const AS_TILE = /<Readout\b[^>]*\blabel=\{t\(\s*['"]cerberus\.provingViews\.shadowScoreboard\.workTypes\.columns\.dollars['"]/;

runCase(async () => {
  const view = filesUnder(FOLDER);
  if (view.length === 0) return broken("no source under src/modules/proving-views/shadow-scoreboard/");
  const model = filesUnder(path.join(FACE, "utils")).filter((f) => /scoreboard/i.test(path.basename(f)));
  const files = view.concat(model);
  const wrong = [];
  let covered = 0;
  let column = null;
  let tile = null;
  for (const f of files) {
    const code = stripComments(fs.readFileSync(f, "utf8"));
    const rel = path.relative(ROOT, f);
    if (/dollars_covered/.test(code)) covered += 1;
    if (AS_COLUMN.test(code)) column = column || rel;
    if (AS_TILE.test(code)) tile = tile || rel;
    const hit = code.match(/.{0,40}recover.{0,30}/i);
    if (hit) wrong.push(rel + ": " + hit[0].trim());
  }
  const en = bulletinBooks().find(([l]) => l === "en");
  const words = en ? scoreboardWords(en[1]) : new Map();
  if (words.size === 0) wrong.push("en has no cerberus.provingViews.shadowScoreboard words");
  for (const [k, v] of words) if (/recover/i.test(v)) wrong.push("en " + k + " = \"" + v + "\"");
  const word = words.get("workTypes.columns.dollars");
  if (!word) wrong.push("en has no word for workTypes.columns.dollars");
  if (!column) wrong.push("no table column of the view is headed by workTypes.columns.dollars");
  if (!tile) wrong.push("no job tile of the view is headed by workTypes.columns.dollars");
  if (model.length > 0 && covered === 0) wrong.push("a scoreboard model is on disk and no file of the view names dollars_covered");
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  return held("the column (" + column + ") and the job tile (" + tile + ") share the heading \"" + word + "\"; "
    + (model.length > 0 ? covered + " file(s) naming dollars_covered" : "no scoreboard model on disk yet") + "; " + words.size + " en strings, none says recovered");
});
