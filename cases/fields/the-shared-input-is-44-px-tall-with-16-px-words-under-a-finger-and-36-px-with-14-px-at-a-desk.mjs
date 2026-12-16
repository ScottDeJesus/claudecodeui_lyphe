// protects: src/shared/ui/Input.tsx
// writes: none
//
// THE SHARED INPUT IS FINGER SIZE ON A PHONE AND DESK SIZE AT A DESK (card c-2750). Settings → Git is opened and every text Input the page draws
// (the Git Name and Git Email fields; the shared Input paints the vv-input class on an <input>) is measured by its box and its computed font size.
// At 390 wide (touch) a field under 44 px tall, or with words under 16 px (iOS Safari zooms the page on focus under 16 px), is broken; at 1440 wide
// the field must still be 36 px tall with 14 px words, since the finger size is only the touch law's (the finger: variant). Before the cure the
// fields measured 326x36 with 14 px words at 390. Nothing is typed or saved; no model call. Browser case at 1440x900 and 390x844.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { walkAtWork, tailOf } from "../lib/at_work_reads.mjs";

const FILE = "src/shared/ui/Input.tsx";
const TOUCH_MIN = 44, FIELD_MIN = 16, DESK_H = 36, DESK_TYPE = 14;

const RUN = `async ({page}) => {
  const out = { probe: 'input-sizes', width: await page.evaluate(() => innerWidth) };
  try { await page.waitForSelector('input.vv-input', { timeout: 20000 }); } catch (e) { out.noField = true; return out; }
  await page.waitForTimeout(800);
  out.fields = await page.evaluate(() => [...document.querySelectorAll('input.vv-input')]
    .filter((e) => !['checkbox', 'radio', 'hidden', 'range', 'file'].includes(e.type))
    .map((e) => {
      const r = e.getBoundingClientRect();
      return { h: Math.round(r.height * 10) / 10, w: Math.round(r.width), type: parseFloat(getComputedStyle(e).fontSize), name: (e.getAttribute('aria-label') || e.placeholder || e.name || e.id || e.type || '').slice(0, 30) };
    })
    .filter((f) => f.h > 0 && f.w > 0));
  return out;
}`;

runCase(async () => {
  const { ran, probes } = await walkAtWork([{ open: "settings-git" }, { step: "input-sizes", run: RUN }]);
  const reads = probes.filter((p) => p.probe === "input-sizes");
  if (reads.length < 2) return cannotRun("the walk gave " + reads.length + " of 2 readings (exit " + ran.status + "): " + tailOf(ran));
  const wrong = [];
  let phoneSeen = 0;
  for (const r of reads) {
    const phone = r.width < 700;
    const where = phone ? "390 wide" : "1440 wide";
    if (r.noField || !r.fields || !r.fields.length) return cannotRun(where + ": Settings → Git drew no Input field");
    if (phone) phoneSeen = r.fields.length;
    const show = (list) => list.slice(0, 3).map((f) => '"' + f.name + '" ' + f.w + "x" + f.h + " at " + f.type + " px").join(", ");
    if (phone) {
      const low = r.fields.filter((f) => f.h < TOUCH_MIN), small = r.fields.filter((f) => f.type < FIELD_MIN);
      if (low.length) wrong.push(where + ": " + low.length + " of " + r.fields.length + " fields are under " + TOUCH_MIN + " px tall (" + show(low) + ") (" + FILE + ")");
      if (small.length) wrong.push(where + ": " + small.length + " of " + r.fields.length + " fields compute under " + FIELD_MIN + " px, so iOS zooms on focus (" + show(small) + ") (" + FILE + ")");
    } else {
      const off = r.fields.filter((f) => f.h !== DESK_H || f.type !== DESK_TYPE);
      if (off.length) wrong.push(where + ": " + off.length + " of " + r.fields.length + " fields are not the desk's " + DESK_H + " px at " + DESK_TYPE + " px (" + show(off) + ") (" + FILE + ")");
    }
  }
  if (!phoneSeen) return cannotRun("390 wide: no field was read");
  if (wrong.length) return broken(wrong.join("; "));
  return held("at 390 wide all " + phoneSeen + " Input fields stand 44 px or taller with 16 px or more words; at 1440 wide they stay 36 px tall at 14 px");
});