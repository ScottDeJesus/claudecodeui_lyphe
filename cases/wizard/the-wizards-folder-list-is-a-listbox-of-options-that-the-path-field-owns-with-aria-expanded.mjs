// protects: src/modules/project-creation-wizard/WorkspacePathField.tsx
// writes: none
//
// THE FOLDER LIST IS A LISTBOX THE PATH INPUT OWNS (card c-2720). With the folder read faked to two rows the list is read while open: its
// container must be role=listbox with an id, every row role=option, and the Workspace Path input aria-expanded=true with aria-controls naming
// that id. After the first row is pressed the input must say aria-expanded=false. Before the cure the list was a bare div of buttons with no
// roles and the input carried neither attribute (measured 2026-12-15). No model call, nothing written.

import { runCase } from "../lib/case.mjs";
import { wizardVerdict } from "../lib/wizard_path_list.mjs";

const BODY = `
  const out = await begin();
  if (out.noWizard || out.noList) return out;
  out.shown = await read();
  await page.locator(ROW).filter({ hasText: 'zzfake-one' }).first().click();
  out.picked = await settle();
  return out;
`;

function check(r, where) {
  const wrong = [];
  const s = r.shown;
  if (s.listRole !== "listbox") wrong.push(where + ": the list's role is " + JSON.stringify(s.listRole) + ", not listbox");
  if (!s.listId) wrong.push(where + ": the list has no id for the input to point at");
  if (s.rowRoles.some((role) => role !== "option")) wrong.push(where + ": the rows' roles are " + JSON.stringify(s.rowRoles) + ", not option");
  if (s.expanded !== "true") wrong.push(where + ": the input's aria-expanded is " + JSON.stringify(s.expanded) + " while the list is open");
  if (!s.controls || s.controls !== s.listId) wrong.push(where + ": the input's aria-controls is " + JSON.stringify(s.controls) + ", not the list's id " + JSON.stringify(s.listId));
  if (r.picked.expanded !== "false") wrong.push(where + ": after a pick the input's aria-expanded is " + JSON.stringify(r.picked.expanded) + ", not false");
  return wrong;
}

runCase(() => wizardVerdict(BODY, check, "the list was a role=listbox with an id, its rows role=option, and the input said aria-expanded and aria-controls, at 1440 and 390 wide"));