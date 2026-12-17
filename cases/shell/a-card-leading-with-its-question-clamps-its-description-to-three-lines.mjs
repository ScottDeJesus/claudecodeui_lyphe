// protects: src/modules/kanban/card-drawer/DrawerBody.tsx, src/modules/kanban/card-drawer/KanbanCardDrawer.tsx, src/modules/kanban/bugScreen.css
// writes: none
//
// Card "On a phone, a bug card waiting on an answer opens with the question hidden below its description" (c-2797).
// The cure clamps the description of a card that leads with its question to about three lines, scrolling inside itself, and only
// then: KanbanCardDrawer.tsx's latch (`asking`) must reach DrawerTitle (DrawerBody.tsx), and bugScreen.css must hold the clamp.
// At 390x844 the card with one unanswered question and a long description is opened and its description field read: 40 to 100 px
// tall, more text than box (scrollHeight over clientHeight) and overflow-y auto or scroll, so the rest is read by scrolling the field.
// The same card with its question answered, at 390x844 and 1440x900, is read the same way: its description keeps 200 px or more
// (the 240 px cap), because a card that waits on no answer has no question to bring up.
// A BROKEN line names the place: bugScreen.css when no clamp rule bounds the field, DrawerBody.tsx and KanbanCardDrawer.tsx when
// the description is still drawn at full height for a card asking, KanbanCardDrawer.tsx when an answered card is clamped.
// Nothing is written: a board write is answered {} by the lib.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { SIZES, openWith, measure } from "../lib/bug_asking_rig.mjs";

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const phone = SIZES.find((s) => s.name === "390x844");
  const asking = await measure((await openWith(t, phone, false)).opening);
  if (!asking.desc) return cannotRun("the open card drew no description field at 390x844");
  const a = asking.desc;
  if (a.h > 100) {
    wrong.push("at 390x844 the description of a card leading with its question is " + a.h + " px tall (max-height " + a.maxH + "), not about three lines: "
      + (parseFloat(a.maxH) <= 100 ? "" : "bugScreen.css sets no clamp; ") + "DrawerBody.tsx draws it unclamped and KanbanCardDrawer.tsx does not hand DrawerTitle the latch");
  } else {
    if (a.h < 40) wrong.push("at 390x844 the clamped description is only " + a.h + " px tall (bugScreen.css)");
    if (!(a.sh > a.ch + 1) || !/auto|scroll/.test(a.oy)) wrong.push("at 390x844 the clamped description cannot be scrolled to its rest (scroll " + a.sh + " in " + a.ch + ", overflow-y " + a.oy + ") — bugScreen.css");
  }
  said.push("390x844 asking " + a.h + " px");
  for (const size of SIZES) {
    const m = await measure((await openWith(t, size, true)).opening);
    if (!m.desc) return cannotRun("the answered card drew no description field at " + size.name);
    if (m.desc.h < 200) wrong.push("at " + size.name + " a card with every question answered has its description clamped to " + m.desc.h + " px — the clamp is not keyed on the card leading with its question (KanbanCardDrawer.tsx, bugScreen.css)");
    said.push(size.name + " answered " + m.desc.h + " px");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("the asking description is clamped and the answered one is whole — " + said.join("; "));
});