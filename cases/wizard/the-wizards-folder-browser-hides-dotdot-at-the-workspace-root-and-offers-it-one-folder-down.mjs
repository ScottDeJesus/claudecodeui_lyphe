// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx, src/modules/project-creation-wizard/utils/pathUtils.ts, server/modules/file-tree/file-tree.service.ts
// writes: none
//
// THE WIZARD'S FOLDER BROWSER OFFERS NO '..' AT THE TOP (card c-2722). Browse folders opens at the top folder the server allows; its '..' row there can only answer a 403 refusal ("Workspace path must be within the allowed workspace root") and change nothing. One folder below, '..' must still be offered and lead back to the top. Browser case at 1440x900 and 390x844; the REAL server answers (browse reads only), nothing is written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf } from "../lib/folder_failed_read.mjs";
import { WALK_DOWN, rootRowChecks } from "../lib/folder_root_row.mjs";

const PLACES = "src/modules/project-creation-wizard/FolderBrowserModal.tsx, utils/pathUtils.ts getParentPath and server/modules/file-tree/file-tree.service.ts browseWorkspace";
const BODY = `
  const out = await begin();
  await openWizardBrowser(out);
  if (out.noWizard || out.noDialog) return out;
` + WALK_DOWN;

runCase(() => folderVerdict({
  steps: [{ open: "home" }, stepOf("browse", BODY)],
  file: PLACES,
  check: (r, where) => rootRowChecks(r, where, PLACES),
  heldWords: "the wizard folder browser offered no '..' at the top folder, offered it one folder down and it led back to the top, at 1440 and 390 wide",
}));
