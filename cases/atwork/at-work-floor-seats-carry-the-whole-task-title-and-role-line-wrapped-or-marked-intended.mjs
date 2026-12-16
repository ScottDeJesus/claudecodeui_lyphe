// protects: src/modules/at-work/atWork.css, src/modules/at-work/AtWorkFloor.tsx
// writes: none
//
// A FLOOR SEAT NEVER CUTS ITS WORDS UNMARKED (card c-2756). Before the cure `.at-work-name, .at-work-caps` forced overflow:hidden, an ellipsis and nowrap on every seat, so a long task title
// (measured 463 to 690 px cut) and the role line were clipped with the whole text only in the sibling button's title. GET /api/dispatch-souls/launches is answered with three running souls of
// long titles and roles, one place each; At work is read on the floor at 1440x900 and 390x844.
// No model call, nothing written (the faked reads are GETs). Words are measured in the page by lib/at_work_cut.mjs: a leaf of text whose own box or an
// ancestor's clip hides part of it, with no data-cut="intended" on it or above it, is cut; a hover title elsewhere is not a way to read it.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkCut, verdictOf } from "../lib/at_work_cut.mjs";

const FILES = {"floor":"src/modules/at-work/atWork.css, src/modules/at-work/AtWorkFloor.tsx: the seat's .at-work-name / .at-work-caps"};

runCase(async () => {
  const { probes, why } = await walkCut({ view: "floor", surfaces: ["floor"], need: {"floor":2} });
  if (why) return cannotRun(why);
  const wrong = verdictOf(probes, FILES);
  if (wrong) return broken(wrong);
  return held("every seat's title and role words on the floor were whole or marked data-cut=\"intended\", at 1440 and 390 wide");
});
