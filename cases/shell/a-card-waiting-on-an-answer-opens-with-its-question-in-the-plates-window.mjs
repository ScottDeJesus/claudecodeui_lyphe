// protects: src/modules/kanban/card-drawer/DrawerBody.tsx, src/modules/kanban/card-drawer/KanbanCardDrawer.tsx, src/modules/kanban/bugScreen.css
// writes: none
//
// Card "On a phone, a bug card waiting on an answer opens with the question hidden below its description" (c-2797).
// KanbanCardDrawer.tsx orders a card that waits on an answer as name, questions, card, ledger, but DrawerTitle (DrawerBody.tsx) draws
// the description as part of the name and nothing told it the sheet leads with its question, so a filed description grew to the 240 px
// cap of `.bug-opening textarea.bug-field` (bugScreen.css) and the question began at the phone plate's bottom edge (y 745 of a window
// ending at 748). The card is answered with one unanswered question and a long description, pressed open at 1440x900 and 390x844,
// and read as it opens: the plate is at its top (scrollTop 0), the card's name is inside the plate's visible window, and the
// question's own words are inside it, top and bottom. A BROKEN line names the places that fail: the description field's computed
// max-height (bugScreen.css), whether DrawerTitle drew it clamped (DrawerBody.tsx) and was told the latch (KanbanCardDrawer.tsx).
// Nothing is written: a board write is answered {} by the lib.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { SIZES, openWith, measure } from "../lib/bug_asking_rig.mjs";

runCase(async (t) => {
  const wrong = [];
  const said = [];
  for (const size of SIZES) {
    const { opening } = await openWith(t, size, false);
    const m = await measure(opening);
    if (!m.sec) return cannotRun("the open card drew no [data-drawer-questions] section at " + size.name);
    if (!m.q) return cannotRun("the Questions section holds no text \"Keep the old hint?\" at " + size.name);
    if (!m.desc || !m.name) return cannotRun("the open card drew no name or description field at " + size.name);
    const seen = m.q.top >= m.win.top && m.q.bottom <= m.win.bottom;
    const nameSeen = m.name.top >= m.win.top && m.name.bottom <= m.win.bottom && m.scrollTop === 0;
    if (!seen) {
      const clampRule = parseFloat(m.desc.maxH) <= 100 ? "" : "bugScreen.css sets no clamp on the description (max-height " + m.desc.maxH + "); ";
      const drew = m.desc.h <= 100 ? "" : "DrawerBody.tsx draws the description " + m.desc.h + " px tall and KanbanCardDrawer.tsx does not tell DrawerTitle the sheet leads with its question; ";
      wrong.push("at " + size.name + " the question starts at y=" + m.q.top + " and ends at " + m.q.bottom + ", outside the plate's window y=" + m.win.top + " to " + m.win.bottom + " (Questions section top y=" + m.sec.top + "); " + clampRule + drew);
    }
    if (!nameSeen) wrong.push("at " + size.name + " the card's name is not whole inside the plate's window or the plate opened scrolled (scrollTop " + m.scrollTop + ", name y=" + m.name.top + " to " + m.name.bottom + ")");
    said.push(size.name + " question y=" + m.q.top + "-" + m.q.bottom + " in window " + m.win.top + "-" + m.win.bottom);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("the question is inside the plate's window at its top at both sizes — " + said.join("; "));
});