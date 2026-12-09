// protects: src/modules/i18n/locales/, src/modules/proving-views/bulletin-compare/, src/modules/proving-views/ProvingTrouble.tsx
// writes: none
// Starting from the locales that carry cerberus.bulletins -> the Proving face and Bulletin compare are written -> en says
// tab Proving, the tabHint, the trouble words and the page's words; every such locale has en's provingViews keys; every
// bulletinCompare key the code names has a string.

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

const WANTED = ["(no subject)", "no conf.", "not page-checked yet", "original bulletin", "need review"];

runCase(async () => {
  const books = bulletinBooks();
  const en = books.find(([l]) => l === "en");
  if (!en) return broken("en carries no cerberus.bulletins");
  const wrong = [];
  const pv = en[1].cerberus.provingViews || {};
  if (pv.tab !== "Proving") wrong.push("en provingViews.tab is " + JSON.stringify(pv.tab));
  if (pv.tabHint !== "Temporary checks on the bulletins, the codex and the machine's estimates") wrong.push("en provingViews.tabHint is " + JSON.stringify(pv.tabHint));
  const trouble = pv.trouble || {};
  if (typeof trouble.retry !== "string") wrong.push("en provingViews.trouble has no retry");
  const bases = Object.keys(en[1].cerberus.bulletins.trouble || {}).filter((k) => k !== "retry").map((k) => k.split("_")[0]);
  for (const b of new Set(bases)) if (!Object.keys(trouble).some((k) => k === b || k.startsWith(b + "_"))) wrong.push("en provingViews.trouble lacks " + b);
  const bc = flat(pv.bulletinCompare, "", new Map());
  if (bc.size === 0) wrong.push("en has no cerberus.provingViews.bulletinCompare words");
  const said = [...bc.values()].map((v) => v.toLowerCase()).join(" | ");
  for (const w of WANTED) if (!said.includes(w)) wrong.push("en bulletinCompare never says " + w);
  const enKeys = [...provingWords(en[1]).keys()];
  for (const [l, j] of books) {
    if (l === "en") continue;
    const theirs = provingWords(j);
    const lacking = enKeys.filter((k) => !theirs.has(k));
    if (lacking.length) wrong.push(l + " lacks " + lacking.length + " provingViews key(s), e.g. " + lacking[0]);
  }
  const named = new Set();
  for (const f of filesUnder(FOLDER)) for (const m of fs.readFileSync(f, "utf8").matchAll(/cerberus\.provingViews\.bulletinCompare\.([A-Za-z0-9_.]*[A-Za-z0-9_])/g)) named.add(m[1]);
  const bcKeys = [...bc.keys()];
  for (const k of named) if (!bc.has(k) && !bcKeys.some((x) => x.startsWith(k + "_") || x.startsWith(k + "."))) wrong.push("code names bulletinCompare." + k + ", no string in en");
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  return held(books.length + " locale(s) carry bulletins; tab, tabHint, trouble and " + bc.size + " bulletinCompare word(s) stand; " + named.size + " key(s) named by the code all said");
});
