// protects: src/modules/project-creation-wizard/WorkspacePathField.tsx
// writes: none
//
// ESCAPE IN THE WORKSPACE PATH INPUT CLOSES THE FOLDER LIST AND ONLY THE LIST (card c-2720; the wizard's own Escape is c-2728). The wizard is
// opened, /tmp/zzfake typed with the folder read faked to two rows, the input focused and Escape pressed once: the list must be gone, the
// wizard must still stand (the list takes the first Escape) and the typed path must be unchanged. Before the cure the list had no key handler
// and stayed open (measured 2026-12-15). No model call, nothing written.

import { runCase } from "../lib/case.mjs";
import { wizardVerdict, TYPED } from "../lib/wizard_path_list.mjs";

const BODY = `
  const out = await begin();
  if (out.noWizard || out.noList) return out;
  await page.focus(INPUT);
  await page.keyboard.press('Escape');
  out.after = await settle();
  return out;
`;

function check(r, where) {
  const wrong = [];
  if (r.after.open) wrong.push(where + ": Escape left the list open (" + r.after.rows + " rows)");
  if (!r.after.wizard) wrong.push(where + ": the first Escape closed the wizard itself, not just the list");
  if (r.after.value !== TYPED) wrong.push(where + ": Escape changed the typed path to '" + r.after.value + "'");
  return wrong;
}

runCase(() => wizardVerdict(BODY, check, "Escape in the path input closed the folder list, left the wizard open and the typed path as it was, at 1440 and 390 wide"));