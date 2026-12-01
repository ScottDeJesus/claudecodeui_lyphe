// The Test Suite face open on Broken, the summary's stats naming case A in regressions.theirs and cases A and B in regressions.open (B with a ticket, A with none), the regressed read listing A and B -> A stands under Waiting on you with No card yet, and B under Regressed with its ticket's title.
//
// protects: src/modules/test-suite/views/BrokenView.tsx, src/modules/test-suite/CaseRow.tsx, src/modules/test-suite/hooks/useSuiteCases.ts, src/modules/test-suite/testSuiteWire.ts, src/modules/test-suite/suiteWords.ts
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { emptyPage, firstLine, liveRow, liveSummary, openFace, openSuiteHost, WAIT_MS, word } from "../lib/test_suite_face.mjs";

// A probe's fault goes here (lib/test_suite_face.mjs, rewrites); the case itself passes none.
const OPTIONS = {};

runCase(async (t) => {
    const base = await liveSummary();
  const row = await liveRow();
  const nonce = Date.now().toString(36);
  const brokeAt = new Date(Date.now() - 3 * 86400000).toISOString();
  const make = (tag) => Object.assign({}, row, { name: "athena-join-probe-" + tag + "-" + nonce, word: "regressed", sentence: "Join probe " + tag + " " + nonce + ": a regressed case the Test Suite face draws." });
  const waiting = make("waiting");
  const other = make("other");
  const ticket = "Join probe ticket " + nonce;
  const regressions = {
    ruled: 0, cured: 0,
    open: [
      { suite: waiting.suite, name: waiting.name, sentence: waiting.sentence, broke_at: brokeAt, walk: null, walk_word: null, ticket: null },
      { suite: other.suite, name: other.name, sentence: other.sentence, broke_at: brokeAt, walk: null, walk_word: null, ticket: { id: 1, state: "filed", title: ticket, board: null, card: null } },
    ],
    theirs: [{ suite: waiting.suite, name: waiting.name, sentence: waiting.sentence, broke_at: brokeAt }],
  };
  const value = Object.assign({ days: 30, suites: [], by_day: [] }, base.stats.ok ? base.stats.value : {}, { regressions: regressions });
  const summary = Object.assign({}, base, { stats: { ok: true, value: value } });
  const cases = (query) => (query.word === "regressed" && Number(query.offset || 0) === 0 ? { at: Date.now(), total: 2, offset: 0, rows: [waiting, other] } : emptyPage(query));
  const host = await openSuiteHost(t, Object.assign({}, OPTIONS, { summary: (n) => Object.assign({}, summary, { at: base.at + n }), cases: cases }));
  const page = host.page;
  const opened = await openFace(page).then(() => null, (e) => firstLine(e));
  if (opened) return broken("the Test Suite face did not open: " + opened);
  const rows = await page.locator("li[data-suite-case]").nth(1).waitFor({ timeout: WAIT_MS }).then(() => true, () => false);
  if (!rows) return broken("Broken drew fewer than the two regressed rows the read answered");
  const groups = await page.$$eval("section[data-suite-group]", (sections) => sections.map((s) => ({ title: ((document.getElementById(s.getAttribute("aria-labelledby")) || {}).textContent || "").trim(), text: s.textContent || "" })));
  const home = (tag) => groups.find((g) => g.text.includes("Join probe " + tag + " " + nonce));
  const theirs = word("testSuite.broken.theirs");
  const regressed = word("testSuite.broken.regressed");
  const noCard = word("testSuite.broken.noCard");
  const a = home("waiting");
  const b = home("other");
  if (!a || !b) return broken("the two regressed rows do not both stand in a group; the groups read " + JSON.stringify(groups.map((g) => g.title)));
  if (a === b) return broken("A and B stand in one group, " + JSON.stringify(a.title));
  if (!a.title.startsWith(theirs)) return broken("the case in regressions.theirs stands under " + JSON.stringify(a.title) + ", not " + theirs);
  if (!b.title.startsWith(regressed)) return broken("the other regressed case stands under " + JSON.stringify(b.title) + ", not " + regressed);
  if (!a.text.includes(noCard)) return broken("the case with no ticket does not say " + noCard);
  if (!b.text.includes(ticket)) return broken("the case with a ticket does not show its title " + JSON.stringify(ticket));
  return held("A under " + JSON.stringify(a.title) + " saying " + noCard + "; B under " + JSON.stringify(b.title) + " with its ticket's title");
});
