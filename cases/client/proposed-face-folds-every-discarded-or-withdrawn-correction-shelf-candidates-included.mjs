// protects: src/modules/rules/
// writes: none
//
// CorrectionsFace's closed test over the ledger's shapes of a correction he discarded or a session withdrew (one the heal queued, state queued, and a chat's candidate, state shelf, as the live ledger holds six) -> each reads closed and folds under the closed count; a pending, filed or undecided shelf rule reads open.
// The shapes are the live heal summary's (2026-12-01): #30 queued/rejected, and #29 a chat's candidate the ledger marks state
// shelf whose decision is rejected and whose words stand on no written shelf. Read as text: the face's isClosed is run as written.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const decided = (status) => ({ status, candidate: "mc-121", refusal: null, decided_at: "2026-11-30T15:10:44.912Z" });
const SHAPES = [
  ["a heal-queued correction he discarded", { state: "queued", decision: decided("rejected") }, true],
  ["a chat's candidate he discarded (state shelf)", { state: "shelf", decision: decided("rejected") }, true],
  ["a heal-queued correction a session withdrew", { state: "queued", decision: decided("withdrawn") }, true],
  ["a chat's candidate a session withdrew (state shelf)", { state: "shelf", decision: decided("withdrawn") }, true],
  ["a heal-queued correction waiting", { state: "queued", decision: decided("pending") }, false],
  ["a correction he filed", { state: "queued", decision: decided("approved") }, false],
  ["a rule found on a shelf, no decision", { state: "shelf", decision: null }, false],
  ["a chat's candidate still waiting (state shelf)", { state: "shelf", decision: decided("pending") }, false],
];

runCase(async () => {
  let text;
  try { text = await readFile(path.join(REPO, "src/modules/rules/CorrectionsFace.tsx"), "utf8"); } catch { return broken("src/modules/rules/CorrectionsFace.tsx is not on disk"); }
  const m = /function isClosed\(\s*rule[^)]*\)[^{]*\{([\s\S]*?)\n\}/.exec(text);
  if (!m) return broken("CorrectionsFace.tsx holds no isClosed(rule) to judge");
  let isClosed;
  try { isClosed = new Function("rule", m[1]); } catch (e) { return broken("isClosed does not read as plain JavaScript: " + e.message); }
  const wrong = [];
  for (const [label, rule, closed] of SHAPES) {
    const got = Boolean(isClosed({ id: 1, quote: "q", shelf: "rules", project: null, queued_at: null, returned_after_filing: 0, rows: [], ...rule }));
    if (got !== closed) wrong.push(label + " reads " + (got ? "closed" : "open"));
  }
  return wrong.length > 0 ? broken(wrong.join("; ")) : held(SHAPES.length + " shapes: discarded and withdrawn fold as closed, queued or shelf alike; waiting, filed and undecided shelf rules stay open");
});
