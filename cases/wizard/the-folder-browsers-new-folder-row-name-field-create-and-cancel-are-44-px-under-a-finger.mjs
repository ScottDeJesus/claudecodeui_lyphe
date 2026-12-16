// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx, src/shared/ui/Input.tsx, src/shared/ui/buttonVariants.ts
// writes: none
//
// THE NEW-FOLDER ROW IS CAUGHT AT 44 PX UNDER A FINGER (card c-2723). On a phone its name field was 170x36, Create 68x36 and Cancel 70x36. A name is typed so Create is enabled and can be hit-tested; it is never pressed. Browser case at 1440x900 and 390x844; the REAL server answers (browse reads only), nothing is created or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf } from "../lib/folder_failed_read.mjs";
import { walkBody, WIZARD_OPEN, rowWrong } from "../lib/folder_presses.mjs";

runCase(() => folderVerdict({
  steps: [{ open: "home" }, stepOf("presses", walkBody(WIZARD_OPEN))],
  file: "src/modules/project-creation-wizard/FolderBrowserModal.tsx, src/shared/ui/Input.tsx and src/shared/ui/buttonVariants.ts",
  check: (r, where) => rowWrong(r, where),
  heldWords: "the new-folder name field, Create and Cancel were each caught at 44x44 or more at 390 wide, and the row showed all three at 1440 wide",
}));
