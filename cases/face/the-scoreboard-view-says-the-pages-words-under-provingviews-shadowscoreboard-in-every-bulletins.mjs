// protects: src/modules/proving-views/shadow-scoreboard/, src/modules/i18n/locales/
// writes: none
// Starting from the locales that carry cerberus.bulletins (en today) -> the Shadow scoreboard view is composed under
// src/modules/proving-views/shadow-scoreboard/ -> each such locale carries cerberus.provingViews.shadowScoreboard with
// en's keys, en holds the page's words (Time window, All time, Last 180 days, Last 30 days, Whose estimates, Everyone, The
// estimator's own estimates, Corporate assignments, Show all work types, No shadow estimate has been frozen for this job
// yet., about half a minute), and every literal shadowScoreboard key the folder's code names is a string in en.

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

const WANTED = ["Time window", "All time", "Last 180 days", "Last 30 days", "Whose estimates", "Everyone",
  "The estimator's own estimates", "Corporate assignments", "Show all work types",
  "No shadow estimate has been frozen for this job yet.", "half a minute"];
const plain = (s) => s.replace(/[‘’]/g, "'");

runCase(async () => {
  const books = bulletinBooks();
  const en = books.find(([l]) => l === "en");
  if (!en) return broken("en carries no cerberus.bulletins");
  const enWords = scoreboardWords(en[1]);
  if (enWords.size === 0) return broken("en has no cerberus.provingViews.shadowScoreboard words");
  const wrong = [];
  const all = [...enWords.values()].map(plain);
  for (const w of WANTED) if (!all.some((s) => s.includes(w))) wrong.push("en lacks \"" + w + "\"");
  for (const [l, j] of books) {
    if (l === "en") continue;
    const theirs = scoreboardWords(j);
    const missing = [...enWords.keys()].filter((k) => !theirs.has(k));
    if (missing.length) wrong.push(l + " lacks " + missing.length + " of en's keys, first " + missing[0]);
  }
  const files = filesUnder(FOLDER);
  if (files.length === 0) return broken("no source under src/modules/proving-views/shadow-scoreboard/");
  const keys = [...enWords.keys()];
  const named = new Set();
  for (const f of files) for (const m of fs.readFileSync(f, "utf8").matchAll(/cerberus\.provingViews\.shadowScoreboard\.([A-Za-z0-9_.]*[A-Za-z0-9_])/g)) named.add(m[1]);
  for (const k of named) if (!enWords.has(k) && !keys.some((x) => x.startsWith(k + "_") || x.startsWith(k + "."))) wrong.push("code names " + k + ", no string in en");
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  return held("en and " + (books.length - 1) + " other bulletins locale(s): " + enWords.size + " keys, the " + WANTED.length + " page words present, " + named.size + " named key(s) resolve");
});
