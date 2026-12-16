// protects: src/modules/file-manager/FilesView.tsx, src/modules/project-creation-wizard/FolderBrowserModal.tsx
// writes: none
//
// PIN A FOLDER: A FAILED READ OF A LATER FOLDER LEAVES THE PRESSED ROW WHERE IT WAS (card c-2762). The Files tab's Pin a folder opens the wizard's folder browser; it is opened on a good two-folder listing, the first folder's row top and the dialog's top and height measured, the read then answered 500 and that folder pressed: the row, the dialog top and the dialog height must read the same after. Browser case at 1440x900 and 390x844; the reads are answered by the walk's fake, nothing is sent or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf, BROWSE, RAW, LISTING, GEOM, stayedPut } from "../lib/folder_rows_stay.mjs";

const OPEN = GEOM + `
  const out = await begin();
  const pin = page.getByRole('button', { name: /Pin a folder/ }).first();
  try { await pin.waitFor({ timeout: 20000 }); } catch (e) { out.noPin = true; return out; }
  await pin.click();
  try { await page.waitForSelector('h3:has-text("Select Folder")', { timeout: 10000 }); } catch (e) { out.noDialog = true; return out; }
  await sleep(1500);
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
  steps: [{ fake: BROWSE, answer: 200, body: LISTING }, { open: "session" }, { open: "files" }, stepOf("good", OPEN), { fake: BROWSE, answer: 500, body: RAW }, stepOf("press", PRESS)],
  file: "src/modules/file-manager/FilesView.tsx via src/modules/project-creation-wizard/FolderBrowserModal.tsx",
  check: (r, where) => stayedPut(r.before, r.after, where, "after a failed read of the folder"),
  heldWords: "Pin a folder: a failed read of a later folder left the pressed row and the dialog's top and height where they were, at 1440 and 390 wide",
}));