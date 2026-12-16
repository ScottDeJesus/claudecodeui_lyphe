// The Test Suite face open on its Cases view -> abc is typed into its search, 80 ms a key -> exactly one GET /api/test-suite/cases follows, carrying q=abc and leaving at least 200 ms after the last key; no read carries q=a or q=ab.
//
// protects: src/modules/test-suite/views/CasesView.tsx, src/modules/test-suite/hooks/useSettledText.ts, src/modules/test-suite/hooks/useSuiteCases.ts, src/modules/test-suite/testSuiteWire.ts, src/shared/api.ts
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { emptyPage, firstLine, liveSummary, openFace, openSuiteHost, QUIET_MS, WAIT_MS, word } from "../lib/test_suite_face.mjs";

// A probe's fault goes here (lib/test_suite_face.mjs, rewrites); the case itself passes none.
const OPTIONS = {};

runCase(async (t) => {
  const base = await liveSummary();
  const host = await openSuiteHost(t, Object.assign({}, OPTIONS, { summary: (n) => Object.assign({}, base, { at: base.at + n }), cases: emptyPage }));
  const page = host.page;
  const reads = host.casesReads;
  const opened = await openFace(page).then(() => null, (e) => firstLine(e));
  if (opened) return broken("the Test Suite face did not open: " + opened);
  await page.getByRole("radiogroup", { name: word("testSuite.views.label") }).getByRole("radio", { name: word("testSuite.views.cases") }).click({ timeout: WAIT_MS });
  const search = page.locator('[data-suite-view="cases"] input[type="search"]').first();
  const drawn = await search.waitFor({ timeout: WAIT_MS }).then(() => true, () => false);
  if (!drawn) return broken("the Cases view drew no search field");
  await page.waitForTimeout(QUIET_MS);
  const mark = reads.length;
  await search.click();
  // The last key is stamped in the page, at its own input event: a stamp taken after pressSequentially returns runs late by the
  // driver's round trip, which a loaded box stretches until a settle that held reads as inside 200 ms.
  await page.evaluate(() => { window.__lastInput = 0; document.addEventListener("input", () => { window.__lastInput = Date.now(); }, true); });
  await search.pressSequentially("abc", { delay: 80 });
  const lastKey = (await page.evaluate(() => window.__lastInput)) || Date.now();
  await page.waitForTimeout(2000);
  const after = reads.slice(mark);
  const asked = after.map((r) => (r.query.q === undefined ? "(no q)" : "q=" + r.query.q)).join(", ") || "nothing";
  const withQ = after.filter((r) => r.query.q !== undefined);
  if (withQ.length === 0) return broken("typing abc sent no read carrying q (after the first key: " + asked + ")");
  if (after.some((r) => r.query.q !== "abc")) return broken("typing abc, 80 ms a key, sent " + asked + ": a read went before the typing settled");
  if (withQ.length !== 1) return broken("typing abc sent " + withQ.length + " reads carrying q=abc, not 1");
  const gap = withQ[0].at - lastKey;
  if (gap < 200) return broken("the q=abc read left " + gap + " ms after the last key, inside the 300 ms settle");
  return held("one read after typing abc, q=abc, " + gap + " ms after the last key; none for a or ab");
});
