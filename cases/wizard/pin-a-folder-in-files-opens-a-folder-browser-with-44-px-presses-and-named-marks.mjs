// protects: src/modules/file-manager/FilesView.tsx, src/modules/project-creation-wizard/FolderBrowserModal.tsx
// writes: none
//
// PIN A FOLDER DRAWS THE SAME BROWSER WITH THE SAME FLOORS (card c-2723). The Files tab's 'Pin a folder' opens FolderBrowserModal, so the fix to its presses and marks must reach that screen too. Browser case at 1440x900 and 390x844; the REAL server answers (browse reads only), nothing is created or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf } from "../lib/folder_failed_read.mjs";
import { walkBody, PIN_OPEN, listWrong, namesWrong } from "../lib/folder_presses.mjs";

const VIA = "FilesView.tsx → ";
runCase(() => folderVerdict({
  steps: [{ open: "session" }, { open: "files" }, stepOf("pin", walkBody(PIN_OPEN))],
  file: "src/modules/file-manager/FilesView.tsx via src/modules/project-creation-wizard/FolderBrowserModal.tsx",
  check: (r, where) => [...listWrong(r, where, VIA), ...(r.width < 700 ? namesWrong(r, where, VIA) : [])],
  heldWords: "Pin a folder's browser caught every press at 44x44 or more and named both head marks at 390 wide, and kept Select and the footer presses at 40 px or less at 1440 wide",
}));
