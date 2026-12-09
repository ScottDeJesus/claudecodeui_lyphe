// protects: src/modules/proving-views/codex-review, src/modules/i18n/locales
// writes: none
// Starting from the locales that carry cerberus.bulletins -> the Codex review view is composed under src/modules/proving-views/codex-review/ -> en carries cerberus.provingViews.codexReview holding the page's words (shown, in review, Approve & activate, Reject, Reset, satisfied by, Show 50 more), every other such locale carries en's keys, and every codexReview key the view's code names has a string in en.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const VIEW = path.join(ROOT, "src/modules/proving-views/codex-review");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const viewFiles = () => fs.existsSync(VIEW) ? fs.readdirSync(VIEW).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(VIEW, f)) : [];

const flat = (o, pre, m) => { if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) flat(v, pre ? pre + "." + k : k, m); else if (typeof o === "string") m.set(pre, o); return m; };
const LOC = path.join(ROOT, "src/modules/i18n/locales");
const books = () => (fs.existsSync(LOC) ? fs.readdirSync(LOC) : []).map((l) => [l, path.join(LOC, l, "common.json")])
  .filter(([, f]) => fs.existsSync(f)).map(([l, f]) => [l, JSON.parse(fs.readFileSync(f, "utf8"))])
  .filter(([, j]) => j.cerberus && j.cerberus.bulletins);
const words = (j) => flat(j.cerberus && j.cerberus.provingViews && j.cerberus.provingViews.codexReview, "", new Map());
const WANTED = [/\bshown\b/i, /in review/i, /approve & activate/i, /^reject$/i, /^reset$/i, /satisfied by/i, /show\s*(50|\{\{\s*\w+\s*\}\})\s*more/i];

runCase(async () => {
  const all = books();
  const en = all.find(([l]) => l === "en");
  if (!en) return broken("en carries no cerberus.bulletins");
  const enWords = words(en[1]);
  if (enWords.size === 0) return broken("en has no cerberus.provingViews.codexReview words");
  const wrong = [];
  const vals = [...enWords.values()].map((v) => v.trim());
  for (const w of WANTED) if (!vals.some((v) => w.test(v))) wrong.push("en has no word matching " + w);
  for (const [l, j] of all) { if (l === "en") continue; const m = words(j); const miss = [...enWords.keys()].filter((k) => !m.has(k)); if (miss.length) wrong.push(l + " lacks " + miss.slice(0, 3).join(", ")); }
  const keys = [...enWords.keys()];
  for (const f of viewFiles()) for (const mm of fs.readFileSync(f, "utf8").matchAll(/cerberus\.provingViews\.codexReview\.([A-Za-z0-9_.]*[A-Za-z0-9_])/g)) {
    const k = mm[1]; if (!enWords.has(k) && !keys.some((x) => x.startsWith(k + "_") || x.startsWith(k + "."))) wrong.push(path.basename(f) + " names " + k + ", no string in en");
  }
  if (viewFiles().length === 0) wrong.push("no file under src/modules/proving-views/codex-review");
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  return held(enWords.size + " en words carry the page's words; " + (all.length - 1) + " other locale(s) match; every key the view names exists");
});
