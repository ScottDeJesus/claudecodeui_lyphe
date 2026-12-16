// protects: src/modules/kanban/bugScreen.css, src/modules/kanban/card-drawer/DrawerBody.tsx, src/modules/kanban/card-drawer/DrawerChecklist.tsx, src/modules/kanban/card-drawer/DrawerIssuesAndTokens.tsx, src/modules/kanban/card-drawer/DrawerQuestions.tsx
// writes: none
//
// Card "On a phone, some buttons and rows in the bug board's open card are hard to tap accurately": every text field of the
// open card is one class, .bug-opening .bug-field (bugScreen.css), an underline input 25 to 32 px tall, and the phone block
// (@media (pointer: coarse), (max-width: 767.98px)) raised rows and tags but no field. The fields: the Title, the description
// and Add a tag (DrawerBody.tsx), Add a step and a step's note (DrawerChecklist.tsx), File an issue (DrawerIssuesAndTokens.tsx)
// and a question's own-words answer (DrawerQuestions.tsx); any other .bug-field drawn (the closing remarks) is read too.
//
// The board is lib/kanban_board.mjs's, every board request answered by the page itself; the card in Questions is answered
// here with one open question that has options, so its Other press draws the answer field, and the Fix step's note press
// opens the note field. Each field is found by its aria-label, read from en/common.json, scrolled to the middle and its catch
// walked by elementFromPoint from its rounded centre, up, down, left and right, a whole pixel a step. At 390x844 each must catch 44x44 or
// more (a textarea too: .bug-opening textarea.bug-field's 42 px floor outranks a bare .bug-field rule). At both sizes each
// draws as an underline (a 1 px bottom border, no other border, no fill); at 1440x900 a one-line field (an input, or the one-row
// textarea of LineField.tsx) stays under 44 px tall, the floor being the phone's alone.
// A BROKEN line names bugScreen.css and the file the short field lives in, or the file whose field is not drawn.
// Nothing is written: a board write is answered {} by the lib and reaches no server.

import fs from "node:fs";
import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { CARDS, detailOf, openBoard, openDrawer } from "../lib/kanban_board.mjs";

const CSS = "src/modules/kanban/bugScreen.css";
const BODY = "src/modules/kanban/card-drawer/DrawerBody.tsx";
const CHECK = "src/modules/kanban/card-drawer/DrawerChecklist.tsx";
const ISSUES = "src/modules/kanban/card-drawer/DrawerIssuesAndTokens.tsx";
const QUESTIONS = "src/modules/kanban/card-drawer/DrawerQuestions.tsx";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 }, finger: false },
  { name: "390x844", viewport: { width: 390, height: 844 }, finger: true },
];
const MIN = 44;
const SLACK = 0.5;
const WAIT_MS = 30000;
const AT = "2026-11-18T12:00:00.000Z";
const LOCALE = new URL("../../src/modules/i18n/locales/en/common.json", import.meta.url);
const FIELDS = [
  { name: "Title", key: "kanban.drawer.title", file: BODY },
  { name: "Description", key: "kanban.drawer.description", file: BODY },
  { name: "Add a tag", key: "kanban.drawer.tagPlaceholder", file: BODY },
  { name: "Add a step", key: "kanban.checklist.add", file: CHECK },
  { name: "Step note", key: "kanban.checklist.note", file: CHECK },
  { name: "File an issue", key: "kanban.issues.file", file: ISSUES },
  { name: "Answer in own words", key: "kanban.questions.other", file: QUESTIONS },
];

const card = CARDS.regress;
const detail = {
  ...detailOf(card),
  questions: [{
    id: card.id + "-q1", cardId: card.id, text: "Keep the old hint?", options: ["Keep it", "Drop it"], multi: false,
    answered: false, selected: [], other: "", sortOrder: 0, createdAt: AT, answeredAt: null,
  }],
};

const fieldOf = (opening, label) => opening.locator('.bug-field[aria-label="' + label + '"]').first();

async function openCard(page, stepLabel) {
  await page.route(new RegExp("/api/kanban/cards/" + card.id + "(\\?|$)"), (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ card: detail }) })
      : route.fallback());
  const opening = await openDrawer(page, card.id);
  await fieldOf(opening, stepLabel).waitFor({ timeout: WAIT_MS }).catch(() => {});
  // The Fix step's note press opens the step's note field.
  const fix = opening.locator("li.ast-step").filter({ has: page.locator(".ast-step-label", { hasText: /^Fix$/ }) }).first();
  const named = fix.locator('button:not(.ast-step-mark):is([aria-label*="note" i], [title*="note" i])');
  const press = (await named.count()) > 0 ? named.first() : fix.locator("button:not(.ast-step-mark)").first();
  if ((await press.count()) > 0) await press.click({ force: true, timeout: 5000 }).catch(() => {});
  // The question's last option is Other: it draws the own-words field.
  const other = opening.locator("li[data-question] button.ast-choice-opt").last();
  if ((await other.count()) > 0) await other.click({ force: true, timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(800); // the drawer's arrival and the opened fields settle
  return opening;
}

const measure = (root, wanted) => (async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const all = Array.from(root.querySelectorAll(".bug-field"));
  const seen = new Set();
  const read = async (el) => {
    el.scrollIntoView({ block: "center", inline: "nearest" });
    await frame();
    const r = el.getBoundingClientRect();
    const inside = (x, y) => { const hit = document.elementFromPoint(x, y); return hit !== null && (hit === el || el.contains(hit)); };
    // HeadlessChrome hits a fractional y over snappedTop−1 < y < snappedBottom, one pixel taller than the box. Where the
    // browser snaps the box to whole pixels, as it does in this drawer, a whole-pixel walk from the rounded centre counts
    // exactly the box's pixels. At a fractional offset in an unsnapped layer it still reads one pixel more: the case
    // the-open-bug-cards-two-hit-walk-rulers-… compares these readings with the box and is what notices that.
    const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
    let up = cy, down = cy, left = cx, right = cx, high = 0, wide = 0;
    if (inside(cx, cy)) {
      while (cy - up < 80 && inside(cx, up - 1)) up -= 1;
      while (down - cy < 80 && inside(cx, down + 1)) down += 1;
      while (cx - left < 400 && inside(left - 1, cy)) left -= 1;
      while (right - cx < 400 && inside(right + 1, cy)) right += 1;
      high = down - up + 1; wide = right - left + 1;
    }
    const s = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(), rows: el.getAttribute("rows"), w: Math.round(r.width * 2) / 2, h: Math.round(r.height * 2) / 2, wide, high,
      top: s.borderTopWidth, right: s.borderRightWidth, left: s.borderLeftWidth, bottom: s.borderBottomWidth,
      bottomStyle: s.borderBottomStyle, fill: s.backgroundColor,
    };
  };
  const out = [];
  for (const f of wanted) {
    const el = all.find((e) => e.getAttribute("aria-label") === f.label);
    if (!el) { out.push({ ...f, missing: true }); continue; }
    seen.add(el);
    out.push({ ...f, ...(await read(el)) });
  }
  for (const el of all) {
    if (seen.has(el)) continue;
    const by = el.getAttribute("aria-labelledby");
    const said = el.getAttribute("aria-label") || (by && document.getElementById(by)?.textContent?.trim()) || el.getAttribute("placeholder") || "unnamed";
    out.push({ name: "the field " + JSON.stringify(said), file: null, ...(await read(el)) });
  }
  return out;
})();

// One short line per file: the kit cuts a verdict at about 400 characters, so every failing place must be named early.
const base = (file) => file.split("/").pop();
function judge(size, fields, wrong) {
  for (const f of fields) {
    if (f.missing) { wrong.push(base(f.file) + ": " + f.name + " not drawn at " + size.name); continue; }
    const where = f.file ? base(f.file) : base(CSS);
    const underline = f.top === "0px" && f.left === "0px" && f.right === "0px" && f.bottom === "1px" && f.bottomStyle === "solid"
      && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(f.fill);
    if (!underline) wrong.push(base(CSS) + ": " + f.name + " not an underline at " + size.name + " (border " + [f.top, f.right, f.bottom, f.left].join("/") + ", fill " + f.fill + ")");
    if (size.finger && (f.wide < MIN - SLACK || f.high < MIN - SLACK)) wrong.push({ where, text: f.name + " " + Math.floor(f.wide) + "x" + f.high });
    if (!size.finger && (f.tag === "input" || f.rows === "1") && f.h >= MIN) wrong.push(base(CSS) + ": " + f.name + " " + f.h + "px tall at " + size.name + ", the floor reached past the phone block");
  }
  return size.name + ": " + fields.filter((f) => !f.missing).map((f) => f.name + " " + (size.finger ? Math.floor(f.wide) + "x" + f.high : f.w + "x" + f.h)).join(", ");
}

/** The verdict: the short fields first, grouped by the file each lives in, then any other fault. */
function verdict(wrong) {
  const short = new Map();
  const rest = [];
  for (const w of wrong) {
    if (typeof w === "string") { rest.push(w); continue; }
    short.set(w.where, [...(short.get(w.where) ?? []), w.text]);
  }
  const lines = [];
  if (short.size) lines.push(base(CSS) + " gives these fields under 44x44 at 390x844 — " + [...short].map(([file, list]) => file + " " + list.join(", ")).join("; "));
  return lines.concat(rest).join("; ");
}

runCase(async (t) => {
  const words = JSON.parse(fs.readFileSync(LOCALE, "utf8"));
  const say = (key) => key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), words);
  const wanted = [];
  for (const f of FIELDS) {
    const label = say(f.key);
    if (typeof label !== "string" || label.length === 0) return cannotRun("en/common.json has no " + f.key + " to find the " + f.name + " field by");
    wanted.push({ ...f, label });
  }
  const stepLabel = wanted.find((f) => f.name === "Add a step").label;
  const wrong = [];
  const said = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    await openBoard(page);
    const opening = await openCard(page, stepLabel);
    said.push(judge(size, await opening.evaluate(measure, wanted), wrong));
  }
  if (wrong.length) return broken(verdict(wrong));
  return held("every .bug-field of the open card draws as an underline and catches 44x44 or more at 390x844, one-line inputs under 44 at 1440x900 — " + said.join("; "));
});
