// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx, src/modules/project-creation-wizard/FolderReadFailure.tsx, src/shared/ui/buttonVariants.ts
// writes: none
//
// A FAILED FIRST READ KEEPS ITS PRESSES AT 44 PX UNDER A FINGER (card c-2723). With GET browse-filesystem answered 500 the dialog shows Try again (FolderReadFailure.tsx, already min-h-11) beside the head's Close and the footer's Cancel, which was 80x40. The reads are answered by the walk's fake, so no folder is touched. Browser case at 1440x900 and 390x844; the REAL server answers (browse reads only), nothing is created or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, stepOf } from "../lib/folder_failed_read.mjs";
import { BROWSE, RAW } from "../lib/folder_failed_read.mjs";
import { FAILED_BODY, failedWrong } from "../lib/folder_presses.mjs";

runCase(() => folderVerdict({
  steps: [{ fake: BROWSE, answer: 500, body: RAW }, { open: "home" }, stepOf("failed", FAILED_BODY)],
  file: "src/modules/project-creation-wizard/FolderBrowserModal.tsx and src/modules/project-creation-wizard/FolderReadFailure.tsx",
  check: (r, where) => failedWrong(r, where),
  heldWords: "Close, Try again and the footer's Cancel were each caught at 44x44 or more at 390 wide, and Try again was offered at 1440 wide",
}));
