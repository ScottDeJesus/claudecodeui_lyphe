// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx
// writes: none
//
// A FAILED FIRST FOLDER READ IS ITS OWN STATE (card c-2721). With GET browse-filesystem answered 500 and Browse folders pressed in the New project wizard, the dialog used to show the raw EACCES text over 'No subfolders found', Path: ~ and an enabled 'Use this folder' that hands ~ back, with no way to try again. Browser case at 1440x900 and 390x844; the reads are answered by the walk's fake, nothing is sent or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, failedFirstRead, stepOf, BROWSE, RAW, LISTING } from "../lib/folder_failed_read.mjs";

const BODY = `
  const out = await begin();
  await openWizardBrowser(out);
  if (out.noWizard || out.noDialog) return out;
  out.read = await readDialog();
  return out;
`;

runCase(() => folderVerdict({
  steps: [{ fake: BROWSE, answer: 500, body: RAW }, { open: "home" }, stepOf("browse", BODY)],
  file: "src/modules/project-creation-wizard/FolderBrowserModal.tsx",
  check: failedFirstRead,
  heldWords: "a failed first read said so in plain words with a Try again press and offered no empty line, no Use this folder and no Path ~, at 1440 and 390 wide",
}));
