// protects: src/modules/proving-views/utils/scoreboardModel.ts, src/modules/proving-views/shadow-scoreboard/, src/modules/proving-views/hooks/
// writes: none
// The Shadow scoreboard as filled → utils/scoreboardModel.ts and the view's screens and hooks are read → the model carries the goal fallback 0.9, the 0.5 tone, 1.05/0.95 ratio words, the 0.005 delta floor, the model/picks_matched signal test, the jobs_scored sort and inferred_total less priced_total, and no screen or hook does any sum (no toFixed, reduce, those thresholds or those keys).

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

const MUST = [["the goal fallback", /\b0\.9\b/], ["the half-way tone", /\b0\.5\b/], ["the high ratio", /\b1\.05\b/], ["the low ratio", /\b0\.95\b/],
  ["the delta floor", /\b0\.005\b/], ["the goal key", /accuracy_rule/], ["the signal serve", /'model'|"model"/], ["the signal picks", /picks_matched/],
  ["the sort key", /jobs_scored/], ["the inferred total", /inferred_total/], ["the priced total", /priced_total/]];
const NEVER = /\.toFixed\(|\.reduce\(|\b1\.05\b|\b0\.95\b|\b0\.005\b|picks_matched|jobs_scored|inferred_total|priced_total|accuracy_rule/g;
runCase(async () => {
  const model = textOf(path.join(MOD, "utils/scoreboardModel.ts"));
  if (model === null) return broken("src/modules/proving-views/utils/scoreboardModel.ts is not on disk");
  const code = stripComments(model);
  const wrong = [];
  const absent = MUST.filter(([, re]) => !re.test(code)).map(([what]) => what);
  if (absent.length > 0) wrong.push("the model carries no " + absent.join(", "));
  const others = [...listTs(path.join(MOD, "shadow-scoreboard"), (f) => f !== "scoreboardFake.ts"), ...listTs(path.join(MOD, "hooks"), (f) => /scoreboard/i.test(f))];
  for (const f of others) {
    const hits = stripComments(textOf(f)).match(NEVER);
    if (hits) wrong.push(path.basename(f) + " sums for itself: " + [...new Set(hits)].join(", "));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("scoreboardModel.ts carries all " + MUST.length + " of its sums; " + others.length + " screens and hooks carry none");
});
