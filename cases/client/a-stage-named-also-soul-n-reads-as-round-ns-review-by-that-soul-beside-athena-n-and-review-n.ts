// protects: src/modules/kanban/utils/walkModel.ts, src/modules/dispatcher/runWords.ts
// writes: none
//
// A joined review (modular-pipelines--settings-row, phase 2): a stage named also-<soul>-<n> is round n's review by that
// soul, read beside athena-<n> and review-<n>. The board's walk reads it through walkReviewOf, the plan card's stage list
// through runKindOf. Both are pure functions of the name, imported in node.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WALK = path.join(REPO, "src/modules/kanban/utils/walkModel.ts");
const WORDS = path.join(REPO, "src/modules/dispatcher/runWords.ts");
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];
const READS: Array<[string, unknown]> = [
  ["also-argus-1", { round: 1, soul: "argus" }],
  ["also-argus-12", { round: 12, soul: "argus" }],
  ["athena-1", { round: 1, soul: "athena" }],
  ["review-2", { round: 2, soul: null }],
  ["builder", null],
  ["fix-pass", null],
  ["also-argus", null],
];
const KINDS: Array<[string, string | null]> = [["also-argus-1", "review"], ["athena-1", "review"], ["review-2", "review"], ["builder", "build"], ["fix-pass-r2", "fix"], ["also-argus", null]];

runCase(async () => {
  let walk: any; let words: any;
  try { walk = await import(pathToFileURL(WALK).href); words = await import(pathToFileURL(WORDS).href); }
  catch (e) { return cannotRun("walkModel.ts or runWords.ts would not load: " + firstLine(e)); }
  if (typeof words.runKindOf !== "function") return cannotRun("runWords.ts exports no runKindOf");
  if (typeof walk.walkReviewOf !== "function") return broken("walkModel.ts exports no walkReviewOf: a stage name is not read as a review at all");
  const wrong: string[] = [];
  for (const [name, want] of READS) {
    const got = walk.walkReviewOf(name);
    if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push("walkReviewOf(" + name + ") read " + JSON.stringify(got) + ", not " + JSON.stringify(want));
  }
  for (const [name, want] of KINDS) {
    const got = words.runKindOf(name);
    if (got !== want) wrong.push("runKindOf(" + name + ") read " + JSON.stringify(got) + ", not " + JSON.stringify(want));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("also-argus-1 read round 1 by argus and a review, beside athena-1, review-2; builder, fix-pass and also-argus read no review");
});
