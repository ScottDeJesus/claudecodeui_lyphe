// protects: cases/shell/every-text-field-in-the-open-bug-card-catches-44px-tall-on-a-phone-and-still-draws-as-an-underline.mjs, cases/shell/a-checklist-steps-mark-press-catches-44px-clear-of-the-next-row-on-a-phone-and-still-draws-20px.mjs
// writes: none
//
// Card "A text field in the open bug card is measured one pixel too tall on phones, so the check cannot…": two cases walk a
// control's catch with document.elementFromPoint from its centre and print what they read. In HeadlessChrome a fractional
// point hits the pixel-snapped box over the open band snappedTop−1 < y < snappedBottom, one pixel taller than the box, and the
// old walk stepped 0.5 px and added 0.5 (high = down − up + 0.5), so a 44 px field printed 45 and a 43 px one still passed.
// The promise: each case's 390x844 readings are whole pixels within half a pixel of the box they measure.
//
// Both cases are run as they stand (node, the runner's own kit in CASES_KIT) and their HELD line read: the field case's
// "390x844: <name> <w>x<h>, …" heights and the checklist case's "390x844 as drawn: <w>x<h>, …" and "390x844 bare steps: …"
// sizes. The truth is read here, in the same board state those cases draw (lib/kanban_board.mjs, the card detail answered
// by the page): each .bug-field's getBoundingClientRect height, and each step mark's catch, the button's box grown by its
// ::before insets. A reading passes when it is an integer within 0.5 of its box. Only items the kit's 400-character cut left
// whole (followed by "," or ";") are read; Title and Add a tag and the first mark must be among them.
// A case that does not end HELD cannot have its readings judged: CANNOT RUN, with its line.
// A BROKEN line names the case file whose ruler misreads, with the readings and the boxes.
// Nothing is written: both cases and this one answer board requests in the page.

import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { CARDS, detailOf, faceOf, openBoard, openDrawer, openingOf } from "../lib/kanban_board.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const FIELD_CASE = "cases/shell/every-text-field-in-the-open-bug-card-catches-44px-tall-on-a-phone-and-still-draws-as-an-underline.mjs";
const MARK_CASE = "cases/shell/a-checklist-steps-mark-press-catches-44px-clear-of-the-next-row-on-a-phone-and-still-draws-20px.mjs";
const PHONE = { width: 390, height: 844 };
const RUN_MS = 300000;
const WAIT_MS = 30000;
const HALF = 0.5;
const AT = "2026-11-18T12:00:00.000Z";
const LOCALE = new URL("../../src/modules/i18n/locales/en/common.json", import.meta.url);
const FIELDS = [
  ["Title", "kanban.drawer.title"], ["Description", "kanban.drawer.description"], ["Add a tag", "kanban.drawer.tagPlaceholder"],
  ["Add a step", "kanban.checklist.add"], ["File an issue", "kanban.issues.file"],
];
const MUST = ["Title", "Add a tag"];
const STEPS = [["Sort", "done"], ["Find the cause", "done"], ["Fix", "active"], ["Review", "pending"], ["Ship", "pending"]];
const NUM = "(\\d+(?:\\.\\d+)?)";

const base = (rel) => rel.split("/").pop();
const round = (n) => Math.round(n * 100) / 100;
const fits = (read, box) => Number.isInteger(read) && Math.abs(read - box) <= HALF;

/** Run one case file as it stands; its verdict line, or "" with the exit. */
function runOther(rel) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(ROOT, rel)], { cwd: ROOT, env: process.env, timeout: RUN_MS, maxBuffer: 16 << 20 }, (error, stdout) => {
      const lines = String(stdout ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
      const verdict = [...lines].reverse().find((l) => /^(HELD|BROKEN|CANNOT RUN)/.test(l)) ?? "";
      resolve({ verdict, exit: error ? (error.code ?? (error.killed ? "killed" : 1)) : 0 });
    });
  });
}

/** The text after the last label, through the next ";" (kept, so its last item counts as whole). */
function segmentAfter(text, label) {
  const at = text.lastIndexOf(label);
  if (at < 0) return "";
  const rest = text.slice(at + label.length);
  const end = rest.indexOf(";");
  return end >= 0 ? rest.slice(0, end + 1) : rest;
}

async function fieldBoxes(t) {
  const words = JSON.parse(fs.readFileSync(LOCALE, "utf8"));
  const say = (key) => key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), words);
  const wanted = FIELDS.map(([name, key]) => ({ name, label: say(key) })).filter((f) => typeof f.label === "string");
  const card = CARDS.regress;
  const page = await withPage(t, { viewport: PHONE });
  await openBoard(page);
  await page.route(new RegExp("/api/kanban/cards/" + card.id + "(\\?|$)"), (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ card: detailOf(card) }) })
      : route.fallback());
  const opening = await openDrawer(page, card.id);
  const title = wanted.find((f) => f.name === "Title");
  if (title) await opening.locator('.bug-field[aria-label="' + title.label + '"]').first().waitFor({ timeout: WAIT_MS }).catch(() => {});
  await page.waitForTimeout(800); // the drawer's arrival settles
  return opening.evaluate((root, list) => list.map((f) => {
    const el = Array.from(root.querySelectorAll(".bug-field")).find((e) => e.getAttribute("aria-label") === f.label);
    return el ? { name: f.name, h: el.getBoundingClientRect().height } : { name: f.name, missing: true };
  }), wanted);
}

async function markCatches(t) {
  const card = CARDS.bug;
  const detail = {
    ...detailOf(card), checklistDone: 2, checklistTotal: STEPS.length,
    checklist: STEPS.map(([text, state], i) => ({
      id: card.id + "-m" + i, cardId: card.id, text, state, sortOrder: i, note: "", createdAt: AT, doneAt: state === "done" ? AT : null,
    })),
  };
  const page = await withPage(t, { viewport: PHONE });
  await openBoard(page);
  await page.route(new RegExp("/api/kanban/cards/" + card.id + "(\\?|$)"), (route) =>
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
  return opening.evaluate((root) => Array.from(root.querySelectorAll("li.ast-step > button.ast-step-mark")).map((btn) => {
    const r = btn.getBoundingClientRect();
    const b = getComputedStyle(btn, "::before");
    const px = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
    const grown = b.content !== "none" && b.position === "absolute";
    return grown ? { w: r.width - px(b.left) - px(b.right), h: r.height - px(b.top) - px(b.bottom) } : { w: r.width, h: r.height };
  }));
}

runCase(async (t) => {
  const [fieldRun, markRun] = await Promise.all([runOther(FIELD_CASE), runOther(MARK_CASE)]);
  for (const [rel, run] of [[FIELD_CASE, fieldRun], [MARK_CASE, markRun]]) {
    if (!run.verdict.startsWith("HELD")) {
      return cannotRun(base(rel) + " ended " + (run.verdict ? run.verdict.slice(0, 160) : "with no verdict line (exit " + run.exit + ")") + ", so its readings cannot be judged");
    }
  }
  const boxes = await fieldBoxes(t);
  const catches = await markCatches(t);

  const fieldWrong = [];
  const fieldSaid = [];
  const reads = [...segmentAfter(fieldRun.verdict, "390x844: ").matchAll(new RegExp("(?:^|, )([^,;:]+?) " + NUM + "x" + NUM + "(?=[,;])", "g"))]
    .map((m) => ({ name: m[1].trim(), high: Number(m[3]) }));
  for (const must of MUST) if (!reads.some((r) => r.name === must)) fieldWrong.push("no 390x844 height printed for " + must);
  for (const r of reads) {
    const box = boxes.find((b) => b.name === r.name && !b.missing);
    if (!box) continue;
    fieldSaid.push(r.name + " " + r.high + "/" + round(box.h));
    if (!fits(r.high, box.h)) fieldWrong.push(r.name + " " + r.high + " for a " + round(box.h) + " box");
  }

  const markWrong = [];
  const markSaid = [];
  if (catches.length === 0) return cannotRun("the bug card's checklist drew no button.ast-step-mark to take a catch from");
  for (const label of ["390x844 as drawn: ", "390x844 bare steps: "]) {
    const items = [...segmentAfter(markRun.verdict, label).matchAll(new RegExp(NUM + "x" + NUM + "(?=[,;])", "g"))].map((m) => [Number(m[1]), Number(m[2])]);
    if (label.includes("drawn") && items.length === 0) markWrong.push("no " + label.trim() + " reading printed");
    items.forEach(([w, h], i) => {
      const c = catches[i];
      if (!c) return;
      markSaid.push(w + "x" + h + "/" + round(c.w) + "x" + round(c.h));
      if (!fits(w, c.w) || !fits(h, c.h)) markWrong.push(label.slice(8, -2) + " #" + (i + 1) + " " + w + "x" + h + " for " + round(c.w) + "x" + round(c.h));
    });
  }

  const lines = [];
  if (fieldWrong.length) lines.push(base(FIELD_CASE) + ": " + fieldWrong.slice(0, 3).join(", "));
  if (markWrong.length) lines.push(base(MARK_CASE) + ": " + markWrong.slice(0, 2).join(", ") + (markWrong.length > 2 ? " +" + (markWrong.length - 2) : ""));
  if (lines.length) return broken(lines.join("; "));
  return held("both rulers print whole pixels within 0.5 of the box at 390x844 — fields read/box " + fieldSaid.join(", ") + "; marks " + markSaid.slice(0, 5).join(", "));
});
