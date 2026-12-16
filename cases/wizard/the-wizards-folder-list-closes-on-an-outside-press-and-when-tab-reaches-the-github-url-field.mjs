// protects: src/modules/project-creation-wizard/WorkspacePathField.tsx
// writes: none
//
// THE NEW PROJECT WIZARD'S FOLDER LIST CLOSES WHEN THE USER MOVES ON (card c-2720). The wizard is opened and /tmp/zzfake typed into Workspace
// Path with the folder read faked to two rows. (1) A press on the wizard's title, outside the list: the list must be gone and the centre of
// the GitHub URL field must answer that field. (2) Typing again reopens the list; Tab from the path field until the GitHub URL field has focus:
// the list must be gone and the field's centre again its own. Before the cure showPathDropdown was set false only on a pick or on 2 characters
// or fewer, so the 2-row list stayed over the GitHub URL field after a press outside and after a Tab (measured 2026-12-15). No model call, nothing written.

import { runCase } from "../lib/case.mjs";
import { wizardVerdict, covered } from "../lib/wizard_path_list.mjs";

const BODY = `
  const out = await begin();
  if (out.noWizard || out.noList) return out;
  await page.click(TITLE);
  out.press = await settle();
  await page.fill(INPUT, '/tmp/zzfak');
  out.reopened = await waitOpen();
  if (!out.reopened) { out.noReopen = true; return out; }
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); const s = await read(); if (s.activeIsGithub) break; }
  out.tab = await settle();
  return out;
`;

function check(r, where) {
  const wrong = [];
  if (r.press.open) wrong.push(where + ": after a press on the wizard's title the list stayed open (" + r.press.rows + " rows) and " + covered(r.press));
  else if (covered(r.press)) wrong.push(where + ": after a press outside the list " + covered(r.press));
  if (!r.tab.activeIsGithub) wrong.push(where + ": Tab never brought focus to the GitHub URL field");
  else if (r.tab.open) wrong.push(where + ": with focus on the GitHub URL field the list stayed open (" + r.tab.rows + " rows) and " + covered(r.tab));
  else if (covered(r.tab)) wrong.push(where + ": with focus on the GitHub URL field " + covered(r.tab));
  return wrong;
}

runCase(() => wizardVerdict(BODY, check, "the folder list closed on a press outside it and when Tab moved focus to the GitHub URL field, and that field's centre answered itself, at 1440 and 390 wide"));