// protects: src/modules/kanban/card-drawer/DrawerBody.tsx, src/modules/kanban/bugScreen.css
// writes: none
//
// DrawerTitle's contract once its title field wraps (a typed 107-character title stands on more than one line before Enter, none on a one-line input): Enter LEAVES the field and the
// blur is what saves (one PATCH, never two), a title is never held with a line break (a paste of "a\nb" is saved "a b"), and an
// emptied title is refused before the round trip and shows the card's old title again.
// The card's detail is answered with a long title (lib/bug_title_rig.mjs); the field [data-bug-title] is read and driven at 1440x900 and
// 390x844 with real keys: Control+A and insertText, Enter, Tab. Every non-GET request to the card is collected from the page; a board
// write is answered {} by lib/kanban_board.mjs and reaches no server.
// BROKEN names DrawerBody.tsx (the keys, the save, the line break) for each step that fails.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { LONG_TITLE, SIZES, openLong } from "../lib/bug_title_rig.mjs";

const NEW = "Late contact and on-site visits for NAPA jobs are logged late when the technician arrives at the shop today";
const titleOf = (w) => { try { return JSON.parse(w.body ?? "{}").title; } catch { return undefined; } };

runCase(async (t) => {
  const wrong = [];
  for (const size of SIZES) {
    const { page, opening, writes } = await openLong(t, size);
    const field = opening.locator("[data-bug-title]").first();
    if ((await field.count()) === 0) return cannotRun("the open card drew no [data-bug-title] field at " + size.name);
    const replace = async (text) => { await field.click(); await page.keyboard.press("Control+A"); await page.keyboard.insertText(text); };
    const focused = () => field.evaluate((el) => document.activeElement === el);
    const valueOf = () => field.inputValue();

    await replace(NEW);
    const box = await field.evaluate((el) => ({ h: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) || 24, tag: el.tagName.toLowerCase() }));
    if (box.h < box.line * 2) wrong.push("DrawerBody.tsx: the typed " + NEW.length + "-character title stays on one line (" + Math.round(box.h) + " px, an <" + box.tag + ">) at " + size.name);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(700);
    if (await focused()) wrong.push("DrawerBody.tsx: Enter left the title focused at " + size.name);
    if (/[\r\n]/.test(await valueOf())) wrong.push("DrawerBody.tsx: Enter put a line break in the title at " + size.name);
    if (writes.length !== 1 || titleOf(writes[0]) !== NEW) wrong.push("DrawerBody.tsx: Enter sent " + writes.length + " updates (" + JSON.stringify(writes.map(titleOf)) + "), not one carrying the new title, at " + size.name);

    await replace("line one\nline two");
    await page.keyboard.press("Tab");
    await page.waitForTimeout(700);
    const after = await valueOf();
    if (/[\r\n]/.test(after)) wrong.push("DrawerBody.tsx: the pasted line break stayed in the title at " + size.name);
    const second = writes[1];
    if (!second || titleOf(second) !== "line one line two") wrong.push("DrawerBody.tsx: a pasted line break was saved as " + JSON.stringify(second ? titleOf(second) : "nothing") + ", not \"line one line two\", at " + size.name);

    const before = writes.length;
    await replace("");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(700);
    if (writes.length !== before) wrong.push("DrawerBody.tsx: an emptied title sent an update at " + size.name);
    if ((await valueOf()) !== LONG_TITLE) wrong.push("DrawerBody.tsx: an emptied title did not show the old title again at " + size.name);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("Enter saved once without a line break, a pasted break became a space and an emptied title was refused, at 1440x900 and 390x844");
});
