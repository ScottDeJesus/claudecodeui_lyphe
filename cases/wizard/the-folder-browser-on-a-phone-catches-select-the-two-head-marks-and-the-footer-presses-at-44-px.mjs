// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx, src/shared/ui/buttonVariants.ts
// writes: none
//
// EVERY PRESS OF THE FOLDER BROWSER IS CAUGHT AT 44 PX UNDER A FINGER (card c-2723). On a phone the row's Select was 61x36, Show hidden folders and Create new folder 36x36, the footer's Cancel 80x40 and Use this folder 132x40; a finger needs 44x44 caught, and a desk keeps its drawn size. Browser case at 1440x900 and 390x844; the REAL server answers (browse reads only), nothing is created or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf } from "../lib/folder_failed_read.mjs";
import { walkBody, WIZARD_OPEN, listWrong } from "../lib/folder_presses.mjs";

runCase(() => folderVerdict({
  steps: [{ open: "home" }, stepOf("presses", walkBody(WIZARD_OPEN))],
  file: "src/modules/project-creation-wizard/FolderBrowserModal.tsx and src/shared/ui/buttonVariants.ts",
  check: (r, where) => listWrong(r, where),
  heldWords: "Select, both head marks, the footer's Cancel and Use this folder and Close were each caught at 44x44 or more at 390 wide, and Select and the footer presses stayed at 40 px or less at 1440 wide",
}));
