// protects: src/modules/kanban/card-drawer/DrawerBody.tsx, src/modules/kanban/bugScreen.css, src/modules/kanban/card-drawer/DrawerChecklist.tsx, src/modules/kanban/card-drawer/DrawerIssuesAndTokens.tsx, src/modules/kanban/card-drawer/DrawerQuestions.tsx
// writes: none
//
// The title's diagnosis named the other fields drawn as .bug-field (bugScreen.css: width 100%, no border, no wrap on an <input>) as
// the same clip, unconfirmed: Add a tag (DrawerBody.tsx), Add a step and a step's note (DrawerChecklist.tsx), File an issue
// (DrawerIssuesAndTokens.tsx) and a question's own-words answer (DrawerQuestions.tsx). Each is filled here with the same 120-character
// text of words and read in the page: nothing of it may scroll inside the field's box, sideways or down. The card is the sibling
// case's (an open question with options, the Fix step's note press), opened at 1440x900 and 390x844; fields are found by aria-label
// read from en/common.json. Nothing is written: no field is submitted and a board write is answered {} by the lib.
// A BROKEN line names the file each short field lives in, grouped, and bugScreen.css, where the class is.

import fs from "node:fs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { SIZES, openLong } from "../lib/bug_title_rig.mjs";

const TEXT = "Check the technician arrival time against the booked window and log the late contact before the visit is closed out today.";
const LOCALE = new URL("../../src/modules/i18n/locales/en/common.json", import.meta.url);
const D = "src/modules/kanban/card-drawer/";
const FIELDS = [
  { name: "Add a tag", key: "kanban.drawer.tagPlaceholder", file: D + "DrawerBody.tsx" },
  { name: "Add a step", key: "kanban.checklist.add", file: D + "DrawerChecklist.tsx" },
  { name: "Step note", key: "kanban.checklist.note", file: D + "DrawerChecklist.tsx" },
  { name: "File an issue", key: "kanban.issues.file", file: D + "DrawerIssuesAndTokens.tsx" },
  { name: "Own-words answer", key: "kanban.questions.other", file: D + "DrawerQuestions.tsx" },
];
const AT = "2026-11-18T12:00:00.000Z";
const withQuestion = (d) => ({ ...d, questions: [{ id: d.id + "-q1", cardId: d.id, text: "Keep the old hint?", options: ["Keep it", "Drop it"], multi: false,
  answered: false, selected: [], other: "", sortOrder: 0, createdAt: AT, answeredAt: null }] });

runCase(async (t) => {
  const words = JSON.parse(fs.readFileSync(LOCALE, "utf8"));
  const say = (key) => key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), words);
  const wanted = FIELDS.map((f) => ({ ...f, label: say(f.key) }));
  const gone = wanted.find((f) => typeof f.label !== "string" || !f.label);
  if (gone) return cannotRun("en/common.json has no " + gone.key + " to find the " + gone.name + " field by");
  const short = new Map();
  const missing = [];
  const said = [];
  for (const size of SIZES) {
    const { page, opening } = await openLong(t, size, withQuestion);
    const fix = opening.locator("li.ast-step").filter({ has: page.locator(".ast-step-label", { hasText: /^Fix$/ }) }).first();
    const named = fix.locator('button:not(.ast-step-mark):is([aria-label*="note" i], [title*="note" i])');
    const press = (await named.count()) > 0 ? named.first() : fix.locator("button:not(.ast-step-mark)").first();
    if ((await press.count()) > 0) await press.click({ force: true, timeout: 5000 }).catch(() => {});
    const other = opening.locator("li[data-question] button.ast-choice-opt").last();
    if ((await other.count()) > 0) await other.click({ force: true, timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(800);
    const row = [];
    for (const f of wanted) {
      const el = opening.locator('.bug-field[aria-label="' + f.label + '"]').first();
      if ((await el.count()) === 0) { missing.push(f.name + " at " + size.name); continue; }
      await el.scrollIntoViewIfNeeded();
      await el.fill(TEXT);
      await page.waitForTimeout(150);
      const m = await el.evaluate((e) => ({ tag: e.tagName.toLowerCase(), cw: e.clientWidth, sw: e.scrollWidth, ch: e.clientHeight, sh: e.scrollHeight, v: e.value }));
      if (m.v !== TEXT) return cannotRun(f.name + " did not keep the filled text at " + size.name);
      const cut = m.sw > m.cw + 1 || m.sh > m.ch + 1;
      if (cut) short.set(f.file, [...(short.get(f.file) ?? []), f.name + " " + size.name + " (" + m.tag + ", " + m.sw + "x" + m.sh + " in " + m.cw + "x" + m.ch + ")"]);
      row.push(f.name + " " + m.tag + (cut ? " CUT" : " whole"));
    }
    said.push(size.name + ": " + row.join(", "));
  }
  if (missing.length) return cannotRun("fields not drawn: " + missing.join(", "));
  if (short.size) return broken("a long text is cut in " + [...short].map(([file, list]) => file.split("/").pop() + " " + list.join(", ")).join("; ") + "; class in src/modules/kanban/bugScreen.css");
  return held("every other text field of the open bug shows a 120-character text whole at both sizes — " + said.join("; "));
});
