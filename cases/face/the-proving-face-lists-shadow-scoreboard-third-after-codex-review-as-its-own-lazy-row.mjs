// protects: src/modules/proving-views/ProvingViews.tsx, src/modules/cerberus/CerberusFoot.tsx, src/modules/i18n/locales/en/common.json
// writes: none
// The Proving face as filled → src/modules/proving-views/ProvingViews.tsx is read → PROVING_VIEWS lists bulletin-compare, codex-review, shadow-scoreboard in that order, the shadow-scoreboard row lazily importing shadow-scoreboard/ShadowScoreboardView with a labelKey en/common.json carries, and the strip's FACES keeps its proving row.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

// CASE_ROOT lets the same case judge a snapshot of the tree (the state before a change); unset, the repo this case sits in.
const ROOT = process.env.CASE_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MOD = path.join(ROOT, "src/modules/proving-views");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const textOf = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null);
const listTs = (dir, test = () => true) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && test(f)).map((f) => path.join(dir, f)) : []);

runCase(async () => {
  const text = textOf(path.join(MOD, "ProvingViews.tsx"));
  if (text === null) return broken("src/modules/proving-views/ProvingViews.tsx is not on disk");
  const code = stripComments(text);
  const at = code.indexOf("PROVING_VIEWS");
  const body = at < 0 ? "" : code.slice(code.indexOf("[", code.indexOf("=", at)), code.indexOf("];", at));
  const rows = body.split(/\n\s*\{\s*id:/).slice(1).map((r) => "id:" + r);
  const ids = rows.map((r) => (r.match(/id:\s*'([^']+)'/) || [])[1]);
  const wrong = [];
  if (ids.join(",") !== "bulletin-compare,codex-review,shadow-scoreboard") wrong.push("PROVING_VIEWS ids are " + JSON.stringify(ids));
  const row = rows.find((r) => /id:\s*'shadow-scoreboard'/.test(r)) || "";
  if (row && !/lazy\(\s*\(\)\s*=>\s*import\(\s*'@\/modules\/proving-views\/shadow-scoreboard\/ShadowScoreboardView'\s*\)/.test(row)) wrong.push("the shadow-scoreboard row does not lazily import shadow-scoreboard/ShadowScoreboardView");
  const key = (row.match(/labelKey:\s*'([^']+)'/) || [])[1];
  if (row && !key) wrong.push("the shadow-scoreboard row has no labelKey");
  if (key) {
    let words = null;
    try { words = JSON.parse(textOf(path.join(ROOT, "src/modules/i18n/locales/en/common.json"))); } catch { /* read below */ }
    const said = key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), words);
    if (typeof said !== "string" || said.trim() === "") wrong.push("en/common.json carries no words for " + key);
  }
  const foot = stripComments(textOf(path.join(ROOT, "src/modules/cerberus/CerberusFoot.tsx")) || "");
  if (!/\{\s*id:\s*'proving',\s*labelKey:\s*'cerberus\.provingViews\.tab'/.test(foot)) wrong.push("CerberusFoot's FACES has no proving row");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("PROVING_VIEWS: " + ids.join(", ") + "; shadow-scoreboard lazy, worded by " + key + "; the strip keeps its proving face");
});
