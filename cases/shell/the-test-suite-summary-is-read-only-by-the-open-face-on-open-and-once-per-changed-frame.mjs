// The app open on any face but the Test Suite -> two test_suite_changed frames arrive, the face is opened, one more frame arrives, the face is left for Bugs and a last frame arrives -> GET /api/test-suite is read never at boot and never while the face is closed, once on opening (twice under the dev double mount), and exactly once for the frame on the open face.
//
// protects: src/modules/test-suite/hooks/useTestSuite.ts, src/modules/test-suite/testSuiteWire.ts, src/shared/api.ts, src/modules/test-suite/TestSuiteTab.tsx, src/modules/project-workspace/WorkspaceMain.tsx, src/App.tsx
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { emptyPage, firstLine, leaveForBugs, liveSummary, openFace, openSuiteHost, settle } from "../lib/test_suite_face.mjs";

// A probe's fault goes here (lib/test_suite_face.mjs, rewrites); the case itself passes none.
const OPTIONS = {};

runCase(async (t) => {
  const base = await liveSummary();
  const host = await openSuiteHost(t, Object.assign({}, OPTIONS, { summary: (n) => Object.assign({}, base, { at: base.at + n }), cases: emptyPage }));
  const page = host.page;
  const reads = host.summaryReads;
  await page.waitForTimeout(2500);
  const faceAtBoot = (await page.locator("[data-test-suite]").count()) > 0;
  if (!faceAtBoot && reads.length !== 0) return broken("with the Test Suite face closed the app read GET /api/test-suite " + reads.length + " times at boot");
  if (faceAtBoot) await leaveForBugs(page);
  const closed = reads.length;
  host.frame();
  host.frame();
  await page.waitForTimeout(2500);
  if (reads.length !== closed) return broken("with the face closed, two test_suite_changed frames made " + (reads.length - closed) + " summary reads, not 0");
  const opened = await openFace(page).then(() => null, (e) => firstLine(e));
  if (opened) return broken("the Test Suite face did not open: " + opened);
  const onOpen = (await settle(page, reads, closed + 1)) - closed;
  if (onOpen < 1 || onOpen > 2) return broken("opening the face read the summary " + onOpen + " times, not once (twice under the dev double mount)");
  const before = reads.length;
  host.frame();
  const afterFrame = await settle(page, reads, before + 1);
  if (afterFrame !== before + 1) return broken("one test_suite_changed frame on the open face took the summary reads from " + before + " to " + afterFrame + ", not one more");
  if (reads[before].query.fresh !== undefined) return broken("the frame's read asked fresh=" + reads[before].query.fresh + "; only refresh() asks fresh");
  await leaveForBugs(page);
  const left = reads.length;
  host.frame();
  await page.waitForTimeout(2500);
  if (reads.length !== left) return broken("after the face closed, one frame made " + (reads.length - left) + " summary reads, not 0");
  return held("no read at boot or for two frames while closed; " + onOpen + " on opening, exactly 1 for a frame on the open face, none for a frame after it closed");
});
