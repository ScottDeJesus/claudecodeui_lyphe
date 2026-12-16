// protects: src/modules/at-work/AtWorkList.tsx
// writes: none
//
// A LIST ROW NEVER CUTS ITS WORDS UNMARKED (card c-2756, the diagnosis's ALSO place). The row's title, role, doing, model and elapsed use Tailwind truncate with the whole text only in the row button's aria-label. The same three running souls are
// read in the list view (localStorage at-work.view = list) at 1440x900 and 390x844.
// No model call, nothing written (the faked reads are GETs). Words are measured in the page by lib/at_work_cut.mjs: a leaf of text whose own box or an
// ancestor's clip hides part of it, with no data-cut="intended" on it or above it, is cut; a hover title elsewhere is not a way to read it.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkCut, verdictOf } from "../lib/at_work_cut.mjs";

const FILES = {"list":"src/modules/at-work/AtWorkList.tsx: the row's truncate spans"};

runCase(async () => {
  const { probes, why } = await walkCut({ view: "list", surfaces: ["list"], need: {"list":2} });
  if (why) return cannotRun(why);
  const wrong = verdictOf(probes, FILES);
  if (wrong) return broken(wrong);
  return held("every list row's words were whole or marked data-cut=\"intended\", at 1440 and 390 wide");
});
