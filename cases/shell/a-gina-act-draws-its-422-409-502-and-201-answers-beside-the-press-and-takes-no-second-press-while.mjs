// protects: src/modules/daybook-feedback/hooks/useNoteActs.ts, src/modules/daybook-feedback/BugForm.tsx, src/modules/daybook-feedback/ActFoot.tsx, src/modules/daybook-feedback/NoteSheet.tsx, src/shared/api.ts
// writes: none
//
// A Bug pressed on a waiting note: the first press (answered 422 after 1.2 s) shows "Filing the bug…" on a disabled press with
// one request out, then the house's REFUSED line; the second (502 with what was made) names the made thing by its title and
// never its ticket number 777; the third (409 decided) leaves nothing running; a 201 ends the form. The answers are this
// case's own, the note is 7101, and the routes are fulfilled in the page: nothing reaches the Daybook, the dispatcher or the
// board and nothing is written.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { ginaTab, openCerberus, openNote, routeLane, stubFeed, until, waitingNote } from "../lib/gina_walk.mjs";

const OUTCOME = { act: "bug", ref: "777", title: "Case made title", note: null, by: "scott", at: "2026-12-18T20:00:00Z" };
const ANSWERS = [
  { status: 422, body: { error: "REFUSED bug file: the words name nothing a fix can be checked against" }, delay: 1200 },
  { status: 502, body: { error: "the Daybook did not record it", made: { act: "bug", ref: "777", title: "Case made title" } } },
  { status: 409, body: { error: "decided", outcome: { ...OUTCOME, act: "aside", ref: null, title: null, note: "already set aside" } } },
  { status: 201, body: { outcome: OUTCOME } },
];

runCase(async (t) => {
  const page = await withPage(t, { viewport: { width: 1440, height: 900 } });
  const lane = { notes: [waitingNote(7101, "The case page shows the visit twice.")], reads: [], posted: [], answer: (_k, _i, _b, n) => ANSWERS[Math.min(n, ANSWERS.length) - 1] };
  await routeLane(page, lane);
  await stubFeed(page);
  await openCerberus(page);
  if ((await ginaTab(page).count()) === 0) return broken("the Cerberus strip holds no Gina tab");
  await ginaTab(page).click({ timeout: 30000 });
  const sheet = await openNote(page, 7101).catch((error) => { throw new Error(`the lane's note 7101 did not open as a sheet: ${String(error.message).split("\n")[0]}`); });
  await sheet.locator('[data-gina-act="bug"]').click({ timeout: 30000 });
  const form = sheet.locator('[data-gina-form="bug"]');
  const press = form.locator('[data-gina-press="bug"]');
  await press.waitFor({ timeout: 30000 });

  await press.click({ timeout: 30000 });
  await page.waitForTimeout(400);
  const label = (await press.innerText()).trim();
  if (!(await press.isDisabled()) || !/Filing the bug/.test(label) || lane.posted.length !== 1) return broken(`while the first press is out the press reads "${label}", disabled ${await press.isDisabled()}, ${lane.posted.length} request(s) sent; it should say Filing the bug…, take no second press, and have sent one`);
  const first = lane.posted[0];
  if (first.id !== 7101 || first.kind !== "bug" || !first.body || typeof first.body.title !== "string" || first.body.priority !== "medium" || typeof first.body.words !== "string") return broken(`the Bug press sent ${JSON.stringify(first)}; it should POST notes/7101/bug with {title, priority: medium, words}`);
  const refused = sheet.locator('[data-gina-refused="bug"]');
  if (!(await until(page, async () => (await refused.count()) === 1, 10000))) return broken("a 422 was answered and no refusal is drawn beside the press");
  if (!/REFUSED bug file: the words name nothing/.test(await refused.innerText())) return broken(`the 422's line is not shown: ${JSON.stringify(await refused.innerText())}`);

  await press.click({ timeout: 30000 });
  const unmade = sheet.locator('[data-gina-unmade="bug"]');
  if (!(await until(page, async () => (await unmade.count()) === 1, 10000))) return broken("a 502 carrying what was made drew no 'made but not recorded' state");
  const said = await unmade.innerText();
  if (!/Case made title/.test(said)) return broken(`the 502 state does not name what was made by its title: ${JSON.stringify(said)}`);
  if (/777/.test(said)) return broken(`the 502 state names the ticket number: ${JSON.stringify(said)}`);

  await press.click({ timeout: 30000 });
  await page.waitForTimeout(1500);
  if (/Filing the bug/.test(await page.locator("[data-gina-sheet]").innerText())) return broken("a 409 left the act running");
  if ((await form.locator('[data-gina-press="bug"]').count()) === 1) {
    await form.locator('[data-gina-press="bug"]').click({ timeout: 30000 });
  }
  if (!(await until(page, async () => (await page.locator('[data-gina-form="bug"]').count()) === 0, 10000))) return broken("a 201 was answered and the Bug form is still open");
  if (lane.posted.length < 3 || lane.posted.length > 4) return broken(`${lane.posted.length} requests were sent for four presses`);
  return held("running: Filing the bug…, disabled, one request; 422 shows the line; 502 names the title and not 777; 409 leaves nothing running; 201 ends the form");
});