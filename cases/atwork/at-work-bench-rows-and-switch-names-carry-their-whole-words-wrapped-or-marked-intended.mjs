// protects: src/modules/at-work/AtWorkBench.tsx, src/modules/at-work/AtWorkSwitches.tsx
// writes: none
//
// A BENCH ROW AND A SWITCH NEVER CUT THEIR WORDS UNMARKED (card c-2756, the diagnosis's ALSO places; the switch group is unconfirmed there and c-2706 reworks it). The waiting row's title and role use max-w-full truncate; the switch names and caption truncate.
// One soul is held by the CPU limit (cpu_wait set), GET /api/autopilot is answered master on with seven routines; At work is read on the floor at 1440x900 and 390x844.
// No model call, nothing written (the faked reads are GETs). Words are measured in the page by lib/at_work_cut.mjs: a leaf of text whose own box or an
// ancestor's clip hides part of it, with no data-cut="intended" on it or above it, is cut; a hover title elsewhere is not a way to read it.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkCut, verdictOf } from "../lib/at_work_cut.mjs";

const FILES = {"bench":"src/modules/at-work/AtWorkBench.tsx: the waiting row's truncate spans","switches":"src/modules/at-work/AtWorkSwitches.tsx: a switch name or the caption"};

runCase(async () => {
  const { probes, why } = await walkCut({ view: "floor", surfaces: ["bench","switches"], need: {"bench":2,"switches":3} });
  if (why) return cannotRun(why);
  const wrong = verdictOf(probes, FILES);
  if (wrong) return broken(wrong);
  return held("the bench row's and every switch's words were whole or marked data-cut=\"intended\", at 1440 and 390 wide");
});
