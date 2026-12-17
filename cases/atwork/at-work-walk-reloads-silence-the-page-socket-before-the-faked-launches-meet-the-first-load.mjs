// protects: cases/lib/at_work_cut.mjs, cases/atwork/at-work-more-in-a-place-press-is-44-px-wide-and-tall-on-a-phone-and-level-with-the-cores.mjs, cases/atwork/at-work-bench-rows-and-switch-names-carry-their-whole-words-wrapped-or-marked-intended.mjs, cases/atwork/at-work-floor-seats-carry-the-whole-task-title-and-role-line-wrapped-or-marked-intended.mjs, cases/atwork/at-work-list-rows-carry-the-whole-task-title-and-role-wrapped-or-marked-intended.mjs
// writes: none
//
// THE AT WORK WALKS SILENCE THE PAGE'S SOCKET BEFORE THEY RELOAD WITH A FAKED ROSTER (card c-2777). SoulLaunchFeed republishes every soul_launch_state frame whole and the REST seed
// never overwrites a newer reading, so on a box with running agents the first live frame replaces a faked GET /api/dispatch-souls/launches and the floor draws the live roster.
// The cure is page.routeWebSocket(() => true, () => {}) before page.reload() in the walk's reload step.
// The sources are read: lib/at_work_cut.mjs and the +N press case, each with the relative modules it imports; a file that holds page.reload must hold routeWebSocket ahead of its first
// page.reload. The press case must reach a reload through such a file, and the three cases that walk through walkCut must import it and carry no reload of their own.
// No model call, no browser, nothing written. BROKEN names each place that fails.

import fs from "node:fs";
import path from "node:path";
import { held, broken, cannotRun, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const rel = (f) => path.relative(ROOT, f);
const CUT = path.join(ROOT, "cases/lib/at_work_cut.mjs");
const PRESS = path.join(ROOT, "cases/atwork", "at-work-more-in-a-place-press-is-44-px-wide-and-tall-on-a-phone-and-level-with-the-cores.mjs");
const WALKERS = ["at-work-bench-rows-and-switch-names-carry-their-whole-words-wrapped-or-marked-intended.mjs","at-work-floor-seats-carry-the-whole-task-title-and-role-line-wrapped-or-marked-intended.mjs","at-work-list-rows-carry-the-whole-task-title-and-role-wrapped-or-marked-intended.mjs"].map((f) => path.join(ROOT, "cases/atwork", f));

const text = (f) => fs.readFileSync(f, "utf8");
// The file itself and the relative modules it imports (one level), each as a path.
function reach(file) {
  const out = [file];
  for (const m of text(file).matchAll(/^import[^\n]*?from\s+"(\.[^"]+)"/gm)) {
    const p = path.resolve(path.dirname(file), m[1]);
    if (fs.existsSync(p) && !out.includes(p) && !p.endsWith("/case.mjs")) out.push(p);
  }
  return out;
}
// The files of a reach that reload the page and do not silence the socket first.
function loud(file) {
  const bad = [];
  let reloads = 0;
  for (const f of reach(file)) {
    const t = text(f);
    const at = t.indexOf("page.reload(");
    if (at < 0) continue;
    reloads += 1;
    const sock = t.indexOf("routeWebSocket(");
    if (sock < 0 || sock > at) bad.push(rel(f));
  }
  return { bad, reloads };
}

runCase(async () => {
  for (const f of [CUT, PRESS, ...WALKERS]) if (!fs.existsSync(f)) return cannotRun("the file is missing: " + rel(f));
  const wrong = [];
  for (const f of [CUT, PRESS]) {
    const { bad, reloads } = loud(f);
    if (reloads === 0) wrong.push(rel(f) + " reaches no page.reload at all (the reload step moved out of its reach)");
    for (const b of bad) wrong.push(rel(f) + ": " + b + " reloads the page with no page.routeWebSocket ahead of it, so a live frame replaces the faked launches");
  }
  for (const f of WALKERS) {
    if (!/from\s+"\.\.\/lib\/at_work_cut\.mjs"/.test(text(f))) wrong.push(rel(f) + " does not walk through lib/at_work_cut.mjs");
    if (/page\.reload\(/.test(text(f))) wrong.push(rel(f) + " reloads the page on its own");
  }
  if (wrong.length) return broken(wrong.length + " places: " + wrong.join("; "));
  return held("every At work reload ahead of a faked roster silences the page's socket first: " + [CUT, PRESS].map((f) => rel(f) + " via " + loud(f).reloads + " reload file(s)").join("; "));
});
