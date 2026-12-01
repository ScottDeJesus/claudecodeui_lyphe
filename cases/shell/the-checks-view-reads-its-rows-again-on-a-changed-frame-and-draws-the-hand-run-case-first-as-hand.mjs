// The Test Suite face open on Checks with its rows read, a nightly check first -> a test_suite_changed frame arrives and the summary answers a new at -> the Checks rows are read again from offset 0 and the hand-run case stands as the first row, its trigger drawn as Hand.
// Told end to end, the face's half (test-suite-screen, seam G): the summary's new at moves turn, turn re-reads the rows.
//
// protects: src/modules/test-suite/views/ChecksView.tsx, src/modules/test-suite/hooks/useSuiteCases.ts, src/modules/test-suite/hooks/useTestSuite.ts, src/modules/test-suite/CaseRow.tsx
// writes: none

import { broken, held, runCase } from "../lib/case.mjs";
import { emptyPage, firstLine, liveRow, liveSummary, openFace, openSuiteHost, WAIT_MS } from "../lib/test_suite_face.mjs";

// A probe's fault goes here (lib/test_suite_face.mjs, rewrites); the case itself passes none.
const OPTIONS = {};

runCase(async (t) => {
  const base = await liveSummary();
  const live = await liveRow();
  const check = (trigger, at) => ({ at: new Date(at).toISOString(), trigger: trigger, word: "held", saw: null });
  const older = Object.assign({}, live, { name: "athena-told-older", sentence: "Athena told case: an older check by the night sweep", word: "holding", newest_run: check("nightly", Date.now() - 3600000) });
  const hand = Object.assign({}, live, { name: "athena-told-hand", sentence: "Athena told case: a check the operator ran by hand", word: "holding", newest_run: check("hand", Date.now()) });
  let after = false;
  const isChecks = (q) => !q.word && q.order === "checked";
  const host = await openSuiteHost(t, Object.assign({}, OPTIONS, {
    summary: (n) => Object.assign({}, base, { at: base.at + n }),
    cases: (q) => {
      if (!isChecks(q)) return emptyPage(q);
      const rows = after ? [hand, older] : [older];
      const offset = Number(q.offset || 0);
      return { at: Date.now(), total: rows.length, offset: offset, rows: rows.slice(offset, offset + Number(q.limit || 50)) };
    },
  }));
  const page = host.page;
  const opened = await openFace(page).then(() => null, (e) => firstLine(e));
  if (opened) return broken("the Test Suite face did not open: " + opened);
  const went = await page.getByRole("radio", { name: "Checks", exact: true }).click({ timeout: WAIT_MS }).then(() => null, (e) => firstLine(e));
  if (went) return broken("the tray's Checks could not be pressed: " + went);
  const first = page.locator('[data-suite-view="checks"] section:last-of-type ul > li').first();
  const firstText = () => first.innerText({ timeout: 1000 }).catch(() => "");
  const until = async (sentence) => { const end = Date.now() + WAIT_MS; while (Date.now() < end) { if ((await firstText()).includes(sentence)) return true; await page.waitForTimeout(150); } return false; };
  if (!(await until(older.sentence))) return broken("Checks drew no first row holding the nightly check within " + WAIT_MS + " ms; it reads: " + (await firstText()).slice(0, 120));
  const summariesBefore = host.summaryReads.length;
  const checksBefore = host.casesReads.filter((r) => isChecks(r.query)).length;
  after = true;
  host.frame();
  if (!(await until(hand.sentence))) {
    const reread = host.casesReads.filter((r) => isChecks(r.query)).length - checksBefore;
    return broken("after a changed frame the first row still reads '" + (await firstText()).replace(/\s+/g, " ").slice(0, 120) + "' (summary reads +" + (host.summaryReads.length - summariesBefore) + ", Checks reads +" + reread + ")");
  }
  const text = (await firstText()).replace(/\s+/g, " ");
  if (!/\bHand\b/.test(text)) return broken("the hand-run row stands first but does not say Hand: " + text.slice(0, 160));
  const fromZero = host.casesReads.filter((r) => isChecks(r.query)).slice(checksBefore).some((r) => Number(r.query.offset || 0) === 0);
  if (!fromZero) return broken("the Checks rows were not read again from offset 0 after the frame");
  return held("one frame -> summary reads +" + (host.summaryReads.length - summariesBefore) + ", Checks re-read from offset 0, first row: " + text.slice(0, 110));
});
