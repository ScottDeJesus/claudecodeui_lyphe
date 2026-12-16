// protects: src/modules/file-manager/FilesView.tsx, src/modules/project-creation-wizard/FolderBrowserModal.tsx
// writes: none
//
// PIN A FOLDER AFTER A FAILED READ (card c-2721). The Files tab's 'Pin a folder' opens the wizard's folder browser; with the read answered 500 it used to offer an enabled 'Use this folder' that would pin the literal ~. Browser case at 1440x900 and 390x844; the reads are answered by the walk's fake, nothing is sent or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, failedFirstRead, stepOf, BROWSE, RAW, LISTING } from "../lib/folder_failed_read.mjs";

const BODY = `
  const out = await begin();
  const pin = page.getByRole('button', { name: /Pin a folder/ }).first();
  try { await pin.waitFor({ timeout: 20000 }); } catch (e) { out.noPin = true; return out; }
  await pin.click();
  try { await page.waitForSelector('h3:has-text("Select Folder")', { timeout: 10000 }); } catch (e) { out.noDialog = true; return out; }
  await sleep(1500);
  out.read = await readDialog();
  return out;
`;

runCase(() => folderVerdict({
  steps: [{ fake: BROWSE, answer: 500, body: RAW }, { open: "session" }, { open: "files" }, stepOf("pin", BODY)],
  file: "src/modules/file-manager/FilesView.tsx via src/modules/project-creation-wizard/FolderBrowserModal.tsx",
  check: failedFirstRead,
  heldWords: "Pin a folder after a failed read showed a plain-words failure with Try again and no enabled Use this folder, at 1440 and 390 wide",
}));
