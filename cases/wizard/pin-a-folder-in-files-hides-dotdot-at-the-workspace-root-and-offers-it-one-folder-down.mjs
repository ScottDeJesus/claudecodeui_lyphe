// protects: src/modules/file-manager/FilesView.tsx, src/modules/project-creation-wizard/FolderBrowserModal.tsx, src/modules/project-creation-wizard/utils/pathUtils.ts, server/modules/file-tree/file-tree.service.ts
// writes: none
//
// PIN A FOLDER OFFERS NO '..' AT THE TOP (card c-2722). The Files tab's 'Pin a folder' opens the wizard's folder browser at the top folder the server allows; its '..' row there can only answer a 403 refusal ("Workspace path must be within the allowed workspace root") and change nothing. One folder below, '..' must still be offered and lead back to the top. Browser case at 1440x900 and 390x844; the REAL server answers (browse reads only), nothing is written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf } from "../lib/folder_failed_read.mjs";
import { WALK_DOWN, rootRowChecks } from "../lib/folder_root_row.mjs";

const PLACES = "src/modules/file-manager/FilesView.tsx via src/modules/project-creation-wizard/FolderBrowserModal.tsx, utils/pathUtils.ts getParentPath and server/modules/file-tree/file-tree.service.ts browseWorkspace";
const BODY = `
  const out = await begin();
  const pin = page.getByRole('button', { name: /Pin a folder/ }).first();
  try { await pin.waitFor({ timeout: 20000 }); } catch (e) { out.noPin = true; return out; }
  await pin.click();
  try { await page.waitForSelector('h3:has-text("Select Folder")', { timeout: 10000 }); } catch (e) { out.noDialog = true; return out; }
  await sleep(1500);
` + WALK_DOWN;

runCase(() => folderVerdict({
  steps: [{ open: "session" }, { open: "files" }, stepOf("pin", BODY)],
  file: PLACES,
  check: (r, where) => rootRowChecks(r, where, PLACES),
  heldWords: "Pin a folder offered no '..' at the top folder, offered it one folder down and it led back to the top, at 1440 and 390 wide",
}));
