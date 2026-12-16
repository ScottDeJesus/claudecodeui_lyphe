// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx
// writes: none
//
// THE TWO HEAD MARKS ARE NAMED AND SAY WHETHER THEY ARE ON (card c-2723). Show hidden folders and Create new folder are bare marks named only by a hover title: no aria-label, no aria-pressed, and no hover on a phone. Browser case at 1440x900 and 390x844; the REAL server answers (browse reads only), nothing is created or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf } from "../lib/folder_failed_read.mjs";
import { walkBody, WIZARD_OPEN, namesWrong } from "../lib/folder_presses.mjs";

runCase(() => folderVerdict({
  steps: [{ open: "home" }, stepOf("presses", walkBody(WIZARD_OPEN))],
  file: "src/modules/project-creation-wizard/FolderBrowserModal.tsx",
  check: (r, where) => namesWrong(r, where),
  heldWords: "Show hidden folders and Create new folder carried an aria-label and an aria-pressed that followed their state, at 1440 and 390 wide",
}));
