// protects: src/modules/kanban/card-drawer/DrawerBody.tsx, src/modules/kanban/bugScreen.css
// writes: none
//
// Card "Bug Opening: the title is a one-line field, so a long title is cut mid-word at the Opening's edge at 390 and 1440".
// DrawerTitle (DrawerBody.tsx) drew the title as an <input data-bug-title>; a one-line input cannot wrap, and .bug-opening .bug-field
// (bugScreen.css) is width:100% with no border, so a title longer than the Opening was cut at its right edge, mid-word, no ellipsis.
// The title must be read whole in its own Opening: the card's detail is answered with a 90-character title holding a 70-character
// unbroken path (lib/bug_title_rig.mjs), the card is opened at 1440x900 and 390x844 and the title field [data-bug-title] is read in
// the page: its value is the whole title, nothing of it scrolls inside the box (scrollWidth/scrollHeight within the client box),
// it stands on two lines or more (24px lines), and its right edge is inside the Opening and the viewport.
// A BROKEN line names DrawerBody.tsx when the title is still an <input>, bugScreen.css when a wrapping field still clips it.
// Nothing is written: a board write is answered {} by the lib.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { LONG_TITLE, SIZES, openLong } from "../lib/bug_title_rig.mjs";

const read = (opening) => opening.evaluate((root) => {
  const el = root.querySelector("[data-bug-title]");
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const o = root.getBoundingClientRect();
  const s = getComputedStyle(el);
  return { tag: el.tagName.toLowerCase(), value: el.value, cw: el.clientWidth, sw: el.scrollWidth, ch: el.clientHeight, sh: el.scrollHeight,
    h: Math.round(r.height * 10) / 10, line: parseFloat(s.lineHeight) || 24, right: r.right, openRight: o.right, vw: innerWidth };
});

runCase(async (t) => {
  const wrong = [];
  const said = [];
  for (const size of SIZES) {
    const { opening } = await openLong(t, size);
    const m = await read(opening);
    if (!m) return cannotRun("the open card drew no [data-bug-title] field at " + size.name);
    if (m.value !== LONG_TITLE) return cannotRun("the title field holds " + JSON.stringify(m.value.slice(0, 40)) + " at " + size.name + ", not the faked long title");
    const cutSide = m.sw > m.cw + 1;
    const cutDown = m.sh > m.ch + 1;
    const oneLine = m.h < m.line * 2;
    const out = m.right > m.openRight + 1 || m.right > m.vw + 1;
    if (m.tag === "input") wrong.push("DrawerBody.tsx draws the title as an <input> at " + size.name + " — a one-line field cuts it (" + m.sw + " px of text in " + m.cw + ")");
    else if (cutSide || cutDown) wrong.push("bugScreen.css clips the wrapping title at " + size.name + " (scroll " + m.sw + "x" + m.sh + " in " + m.cw + "x" + m.ch + ")");
    if (m.tag !== "input" && oneLine) wrong.push("the title stands on one line at " + size.name + " (" + m.h + " px)");
    if (out) wrong.push("the title's right edge " + Math.round(m.right) + " is past the Opening " + Math.round(m.openRight) + " at " + size.name);
    said.push(size.name + " " + m.tag + " " + m.cw + "x" + m.ch + " box, " + m.h + " px tall");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("the 90-character title is read whole on several lines at both sizes — " + said.join("; "));
});
