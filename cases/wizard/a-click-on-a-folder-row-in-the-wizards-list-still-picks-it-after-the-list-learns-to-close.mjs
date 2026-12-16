// protects: src/modules/project-creation-wizard/WorkspacePathField.tsx
// writes: none
//
// A PRESS ON A FOLDER ROW STILL PICKS IT AFTER THE LIST HAS LEARNED TO CLOSE (card c-2720). The list now closes on blur and outside press; the
// press on a row blurs the input before its click lands, so a close that wins that race swallows the pick. With the folder read faked to two
// rows: a press on the wizard's title must close the list; typing again reopens it; a real mouse press and release on the first row must then
// set the path to /tmp/zzfake-one and close the list, with the wizard still open and the GitHub URL field's centre answering itself. Before the
// cure the press on the title left the list open (measured 2026-12-15). No model call, nothing written.

import { runCase } from "../lib/case.mjs";
import { wizardVerdict, covered } from "../lib/wizard_path_list.mjs";

const BODY = `
  const out = await begin();
  if (out.noWizard || out.noList) return out;
  await page.click(TITLE);
  out.press = await settle();
  await page.fill(INPUT, '/tmp/zzfak');
  out.again = await waitOpen();
  if (!out.again) { out.noReopen = true; return out; }
  await page.locator(ROW).filter({ hasText: 'zzfake-one' }).first().click();
  out.one = await settle();
  return out;
`;

function check(r, where) {
  const wrong = [];
  if (r.press.open) wrong.push(where + ": a press on the wizard's title left the list open (" + r.press.rows + " rows)");
  const s = r.one;
  if (s.value !== "/tmp/zzfake-one") wrong.push(where + ": a press on the first row left the path '" + s.value + "', not /tmp/zzfake-one");
  if (s.open) wrong.push(where + ": the list stayed open after the pick");
  if (!s.wizard) wrong.push(where + ": the wizard closed on the pick");
  if (covered(s)) wrong.push(where + ": after the pick " + covered(s));
  return wrong;
}

runCase(() => wizardVerdict(BODY, check, "a press on the title closed the list, and after typing again a mouse press on a row picked its folder, closed the list and left the wizard open, at 1440 and 390 wide"));