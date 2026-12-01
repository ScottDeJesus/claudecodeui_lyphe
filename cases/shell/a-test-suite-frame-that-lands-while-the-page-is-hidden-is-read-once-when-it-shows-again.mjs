// The Test Suite face open -> the page goes hidden, two test_suite_changed frames arrive, the page shows again, then it hides and shows once more with no frame -> no summary read while hidden, exactly one at the visibilitychange to visible, and none for the show that missed no frame.
//
// protects: src/modules/test-suite/hooks/useTestSuite.ts
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { emptyPage, firstLine, liveSummary, openFace, openSuiteHost, setHidden, settle } from "../lib/test_suite_face.mjs";

// A probe's fault goes here (lib/test_suite_face.mjs, rewrites); the case itself passes none.
const OPTIONS = {};

runCase(async (t) => {
  const base = await liveSummary();
  const host = await openSuiteHost(t, Object.assign({}, OPTIONS, { summary: (n) => Object.assign({}, base, { at: base.at + n }), cases: emptyPage }));
  const page = host.page;
  const reads = host.summaryReads;
  const opened = await openFace(page).then(() => null, (e) => firstLine(e));
  if (opened) return broken("the Test Suite face did not open: " + opened);
  const shown = await settle(page, reads, 1);
  await setHidden(page, true);
  host.frame();
  host.frame();
  await page.waitForTimeout(2500);
  if (reads.length !== shown) return broken("two frames while the page was hidden made " + (reads.length - shown) + " summary reads, not 0");
  await setHidden(page, false);
  const back = await settle(page, reads, shown + 1, 2500);
  if (back !== shown + 1) return broken("showing the page after two missed frames took the summary reads from " + shown + " to " + back + ", not one more");
  await setHidden(page, true);
  await page.waitForTimeout(500);
  await setHidden(page, false);
  await page.waitForTimeout(2500);
  if (reads.length !== back) return broken("a hide and show with no frame between made " + (reads.length - back) + " summary reads, not 0");
  return held("hidden: 0 reads for two frames; shown again: exactly 1; a hide and show with no frame: 0");
});
