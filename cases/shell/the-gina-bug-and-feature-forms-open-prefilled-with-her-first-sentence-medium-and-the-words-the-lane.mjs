// protects: src/modules/daybook-feedback/BugForm.tsx, src/modules/daybook-feedback/FeatureForm.tsx, src/modules/daybook-feedback/utils/ginaWords.ts, src/modules/daybook-feedback/hooks/useNotesRead.ts
// writes: none
//
// Two notes read from the lane (7201 short, 7202 a 260-character run with no full stop), each opened and pressed Bug: the title
// is her first sentence (at most 200 characters), the priority Medium, the words hers verbatim then a blank line, "Gina sent
// this from the Daybook on …", "Where she was: …", and "Note <id>, sent by <email> through <door>."; the Feature form's goal
// begins with her words and holds the Gina-sent line. The lane's answers are this case's own. Nothing is written.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { ginaTab, openCerberus, openNote, routeLane, stubFeed, waitingNote } from "../lib/gina_walk.mjs";

const SHORT = "Case: the visit shows twice on Thursday. It is in both rows.";
const LONG = Array.from({ length: 52 }, (_, i) => `word${i}`).join(" ");

runCase(async (t) => {
  const page = await withPage(t, { viewport: { width: 1440, height: 900 } });
  const lane = { notes: [waitingNote(7201, SHORT, 20), waitingNote(7202, LONG, 10)], reads: [], posted: [], answer: null };
  await routeLane(page, lane);
  await stubFeed(page);
  await openCerberus(page);
  if ((await ginaTab(page).count()) === 0) return broken("the Cerberus strip holds no Gina tab");
  await ginaTab(page).click({ timeout: 30000 });
  const out = [];
  for (const [id, words, title] of [[7201, SHORT, "Case: the visit shows twice on Thursday."], [7202, LONG, null]]) {
    const sheet = await openNote(page, id).catch((error) => { throw new Error(`the lane's note ${id} did not open as a sheet: ${String(error.message).split("\n")[0]}`); });
    await sheet.locator('[data-gina-act="bug"]').click({ timeout: 30000 });
    const form = sheet.locator('[data-gina-form="bug"]');
    await form.waitFor({ timeout: 30000 });
    const got = await form.getByLabel("Title").inputValue();
    if (got.length > 200 || (title !== null && got !== title) || (title === null && !got.startsWith("word0 word1 word2"))) return broken(`note ${id}: the Bug title is ${JSON.stringify(got.slice(0, 80))} (${got.length} characters); it should be her first sentence, at most 200`);
    const medium = await form.getByRole("radio", { name: "Medium", exact: true }).getAttribute("aria-checked");
    if (medium !== "true") return broken(`note ${id}: priority Medium is not the one chosen (aria-checked ${medium})`);
    const text = await form.getByLabel("What the ticket says").inputValue();
    if (!text.startsWith(`${words}\n\nGina sent this from the Daybook on `)) return broken(`note ${id}: the ticket's words do not begin with her words, a blank line and the Gina-sent line: ${JSON.stringify(text.slice(0, 120))}`);
    if (!/\nWhere she was: .+\.\n/.test(text)) return broken(`note ${id}: no "Where she was: …." line in ${JSON.stringify(text.slice(-200))}`);
    if (!text.endsWith(`Note ${id}, sent by gina@example.com through tailnet.`)) return broken(`note ${id}: the words do not end with the Note line: ${JSON.stringify(text.slice(-90))}`);
    await form.locator("[data-gina-cancel]").click({ timeout: 30000 });
    out.push(`${id}: ${got.length}-character title`);
    if (id === 7201) {
      await sheet.locator('[data-gina-act="feature"]').click({ timeout: 30000 });
      const goal = await sheet.locator('[data-gina-form="feature"]').getByLabel("Goal").inputValue();
      if (!goal.startsWith(SHORT) || !/Gina sent this from the Daybook on /.test(goal)) return broken(`the Feature goal is ${JSON.stringify(goal.slice(0, 140))}; it should hold her words and the Gina-sent line`);
      await sheet.locator('[data-gina-form="feature"] [data-gina-cancel]').click({ timeout: 30000 });
      await page.keyboard.press("Escape");
    }
  }
  return held(`both Bug forms prefilled (${out.join("; ")}), Medium chosen, the words built as the lane does; the Feature goal holds her words and the Gina-sent line`);
});