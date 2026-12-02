// protects: src/shared/ui/verve/astrolabe.css, src/modules/kanban/card-drawer/DrawerChecklist.tsx
// writes: none
//
// Card "On a phone, the 'Mark this step pending' button in the checklist is hard to tap": the checklist's mark
// (DrawerChecklist.tsx ChecklistRow, button.ast-step-mark in li.ast-step) draws a 20 px circle and catches a finger through a
// transparent ::before at inset -12px under @media (pointer: coarse), (max-width: 767.98px) (astrolabe.css). Nothing in the
// sheet makes a step row 44 px tall: today the drawer's rows reach 44 px only because the row's note press is finger:size-11.
// A step row holding just its mark and a one-line label is 20 px tall and stands 32 px below the one before, so the next
// row's catch (positioned, drawn later) covers the bottom 12 px of the previous one's: 44x32, the card's number.
//
// The board is lib/kanban_board.mjs's, every board request answered by the page itself; the bug card's detail is answered
// here with five steps (done, done, active, pending, pending), one-line labels, no notes and no feed, so no step draws stages.
// At 390x844 each mark is scrolled to the middle and its catch walked by elementFromPoint from its centre, up, down, left and
// right, a whole pixel a step: the run still landing on the mark must be 44 px each way. It is read twice: the drawer as drawn, then
// the bare step list (a style the case adds hides every child of li.ast-step but the mark and the body, so the shared sheet
// alone holds the rows apart). At 1440x900 and 390x844 each circle draws 20x20.
// A BROKEN line names astrolabe.css for a catch or a circle, DrawerChecklist.tsx for a step drawn without its named mark.
// Nothing is written.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { CARDS, detailOf, openBoard, faceOf, openingOf } from "../lib/kanban_board.mjs";

const CSS = "src/shared/ui/verve/astrolabe.css";
const ROW = "src/modules/kanban/card-drawer/DrawerChecklist.tsx";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 }, finger: false },
  { name: "390x844", viewport: { width: 390, height: 844 }, finger: true },
];
const MIN = 44;
const DRAWN = 20;
const SLACK = 0.5;
const WAIT_MS = 30000;
const AT = "2026-11-18T12:00:00.000Z";
const STEPS = [["Sort", "done"], ["Find the cause", "done"], ["Fix", "active"], ["Review", "pending"], ["Ship", "pending"]];

const card = CARDS.bug;
const detail = {
  ...detailOf(card),
  checklistDone: 2, checklistTotal: STEPS.length,
  checklist: STEPS.map(([text, state], i) => ({
    id: `${card.id}-m${i}`, cardId: card.id, text, state, sortOrder: i, note: "", createdAt: AT, doneAt: state === "done" ? AT : null,
  })),
};

async function openSteps(page) {
  await page.route(new RegExp(`/api/kanban/cards/${card.id}(\\?|$)`), (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ card: detail }) })
      : route.fallback());
  const ring = faceOf(page, card.id);
  await ring.waitFor({ state: "attached", timeout: WAIT_MS });
  const at = ((await ring.getAttribute("data-ring-items")) ?? "").split(" ").indexOf(card.id);
  await ring.focus();
  await page.keyboard.press("Home");
  for (let step = 0; step < at; step += 1) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  const opening = openingOf(page, card.id);
  await opening.waitFor({ timeout: WAIT_MS });
  await opening.getByText(STEPS[3][0], { exact: true }).first().waitFor({ timeout: WAIT_MS });
  await page.waitForTimeout(800); // the marks' pop and the drawer's arrival settle
  return opening;
}

const measure = (root) => (async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const out = [];
  let lastTop = null;
  const pitches = [];
  for (const li of root.querySelectorAll("li.ast-step")) {
    const label = li.querySelector(".ast-step-label")?.textContent ?? li.textContent.slice(0, 30);
    const btn = li.querySelector(":scope > button.ast-step-mark");
    if (!btn) { out.push({ label, missing: true }); continue; }
    btn.scrollIntoView({ block: "center", inline: "nearest" });
    await frame();
    const r = btn.getBoundingClientRect();
    const inside = (x, y) => { const hit = document.elementFromPoint(x, y); return hit !== null && (hit === btn || btn.contains(hit)); };
    // HeadlessChrome hits a fractional y over snappedTop−1 < y < snappedBottom, one pixel taller than the box. Where the
    // browser snaps the box to whole pixels, as it does in this drawer, a whole-pixel walk from the rounded centre counts
    // exactly the box's pixels. At a fractional offset in an unsnapped layer it still reads one pixel more: the case
    // the-open-bug-cards-two-hit-walk-rulers-… compares these readings with the box and is what notices that.
    const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
    let up = cy, down = cy, left = cx, right = cx, high = 0, wide = 0;
    if (inside(cx, cy)) {
      while (cy - up < 80 && inside(cx, up - 1)) up -= 1;
      while (down - cy < 80 && inside(cx, down + 1)) down += 1;
      while (cx - left < 80 && inside(left - 1, cy)) left -= 1;
      while (right - cx < 80 && inside(right + 1, cy)) right += 1;
      high = down - up + 1; wide = right - left + 1;
    }
    const top = li.getBoundingClientRect().top + window.scrollY;
    out.push({ label, name: btn.getAttribute("aria-label") ?? "", w: r.width, h: r.height, wide, high, liTop: top });
  }
  return out;
})();

const BARE = "li.ast-step > :not(.ast-step-mark):not(.ast-step-body) { display: none !important; }";

function judge(size, read, marks, wrong) {
  const drawnMarks = marks.filter((m) => !m.missing);
  if (marks.length !== STEPS.length || drawnMarks.length !== STEPS.length) {
    wrong.push(`${ROW}: at ${size.name} (${read}) the drawer drew ${marks.length} steps with ${drawnMarks.length} button.ast-step-mark, not ${STEPS.length} of each`);
  }
  for (const m of drawnMarks) {
    if (!/^Mark this step /.test(m.name)) wrong.push(`${ROW}: at ${size.name} the mark of "${m.label}" is named "${m.name}", not "Mark this step …"`);
    if (Math.abs(m.w - DRAWN) > SLACK || Math.abs(m.h - DRAWN) > SLACK) wrong.push(`${CSS}: at ${size.name} (${read}) the mark of "${m.label}" draws ${m.w}x${m.h}, not the 20x20 circle`);
  }
  if (size.finger) {
    const short = drawnMarks.filter((m) => m.wide < MIN - SLACK || m.high < MIN - SLACK);
    if (short.length) wrong.push(`${CSS}: at ${size.name} (${read}) ${short.map((m) => `"${m.name}" (${m.label}) catches ${m.wide}x${m.high}`).join(", ")} clear of the rows after it, under 44x44`);
  }
  return `${size.name} ${read}: ${drawnMarks.map((m) => `${m.wide}x${m.high}`).join(", ")}`;
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    await openBoard(page);
    const opening = await openSteps(page);
    said.push(judge(size, "as drawn", await opening.evaluate(measure), wrong));
    if (size.finger) {
      await page.addStyleTag({ content: BARE });
      await page.waitForTimeout(300);
      said.push(judge(size, "bare steps", await opening.evaluate(measure), wrong));
    }
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(`every checklist mark draws 20x20 and, as drawn and as a bare step list, catches 44x44 or more clear of the next row at 390x844 — ${said.join("; ")}`);
});
