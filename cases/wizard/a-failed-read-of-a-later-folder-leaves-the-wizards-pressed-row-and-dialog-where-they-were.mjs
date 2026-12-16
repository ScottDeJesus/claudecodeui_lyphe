// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx
// writes: none
//
// A FAILED READ OF A LATER FOLDER LEAVES THE PRESSED ROW AND THE DIALOG WHERE THEY WERE (card c-2762, a regression of c-2721). The wizard's Browse folders is opened on a good two-folder listing, the first folder's row top and the dialog's top and height are measured, the read is then answered 500 and that folder pressed: the row, the dialog top and the dialog height must read the same after (the dialog is centred, so any change in its height moves every row under the pointer). Browser case at 1440x900 and 390x844; the reads are answered by the walk's fake, nothing is sent or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf, BROWSE, RAW, LISTING, GEOM, stayedPut } from "../lib/folder_rows_stay.mjs";

const OPEN = GEOM + `
  const out = await begin();
  await openWizardBrowser(out);
  if (out.noWizard || out.noDialog) return out;
  out.before = await geom('zzfake-one');
  if (out.before.rowTop === null) out.noRows = true;
  return out;
`;
const PRESS = GEOM + `
  const out = await begin();
  await page.locator(DLG + ' button').filter({ hasText: 'zzfake-one' }).first().click();
  await sleep(1500);
  out.after = await geom('zzfake-one');
  return out;
`;

runCase(() => folderVerdict({
  steps: [{ fake: BROWSE, answer: 200, body: LISTING }, { open: "home" }, stepOf("good", OPEN), { fake: BROWSE, answer: 500, body: RAW }, stepOf("press", PRESS)],
  file: "src/modules/project-creation-wizard/FolderBrowserModal.tsx",
  check: (r, where) => stayedPut(r.before, r.after, where, "after a failed read of the folder"),
  heldWords: "a failed read of a later folder left the pressed row and the dialog's top and height where they were, at 1440 and 390 wide",
}));