// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx
// writes: none
//
// A READ OF A LATER FOLDER KEEPS THE SCROLLED LIST DRAWN, IN PLACE AND UNPRESSABLE (card c-2762). The wizard's Browse folders is opened on a 40-folder listing, the list scrolled down and a row in view noted; the next read is answered late (6 s) and that row pressed: 0.8 s later, while the read is still out, all 40 rows must still be drawn at the same scroll position and row top, the dialog at the same height, and the pressed row must take no second press (disabled, covered or pointer-events none). A spinner that replaces the list loses the rows and the scroll. Browser case at 1440x900 and 390x844; the reads are answered by the walk's fake, nothing is sent or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf, BROWSE, LONG, GEOM, stayedPut } from "../lib/folder_rows_stay.mjs";

const OPEN = GEOM + `
  const out = await begin();
  await openWizardBrowser(out);
  if (out.noWizard || out.noDialog) return out;
  const name = await scrollPick();
  await sleep(400);
  if (!name) { out.noRows = true; return out; }
  await page.evaluate((n) => { window.__zzName = n; }, name);
  out.before = await geom(name);
  if (!out.before.scrolls || out.before.scrollTop < 100 || out.before.rows !== 40) out.noRows = true;
  return out;
`;
const PRESS = GEOM + `
  const out = await begin();
  const name = await page.evaluate(() => window.__zzName || '');
  if (!name) { out.noRows = true; return out; }
  await page.locator(DLG + ' button').filter({ hasText: name }).first().click();
  await sleep(800);
  out.during = await geom(name);
  return out;
`;

function check(r, where) {
  const wrong = stayedPut(r.before, r.during, where, "while the read of the next folder was still out");
  const b = r.before, a = r.during;
  if (!a || !a.open) return wrong;
  if (a.rows !== b.rows) wrong.push(where + ": " + a.rows + " of the " + b.rows + " folder rows are drawn while the read is out (the list was swapped away)");
  if (a.scrollTop === null || Math.abs(a.scrollTop - b.scrollTop) > 1) wrong.push(where + ": the list scroll went from " + b.scrollTop + " to " + a.scrollTop + " while the read is out");
  if (a.pressable) wrong.push(where + ": the pressed row can be pressed again while its read is out");
  return wrong;
}

runCase(() => folderVerdict({
  steps: [{ fake: BROWSE, answer: 200, body: LONG }, { open: "home" }, stepOf("good", OPEN), { fake: BROWSE, answer: "delay", ms: 6000 }, stepOf("press", PRESS)],
  file: "src/modules/project-creation-wizard/FolderBrowserModal.tsx",
  check,
  heldWords: "while a later folder's read was out the 40-row list stayed drawn at its scroll and row top, the dialog kept its height and the row took no second press, at 1440 and 390 wide",
}));