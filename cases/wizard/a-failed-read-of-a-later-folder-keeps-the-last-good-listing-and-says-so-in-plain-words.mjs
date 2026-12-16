// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx
// writes: none
//
// A FAILED READ OF A LATER FOLDER KEEPS THE LAST GOOD LISTING (card c-2721; c-2722 wants error and Path to agree). The browser is opened on a good listing, the read is then answered 500 and a folder is pressed: the listing must stay, the Path row must stay on the last good path, and the failure must be said in plain words, never as the server's EACCES text. Browser case at 1440x900 and 390x844; the reads are answered by the walk's fake, nothing is sent or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, failedFirstRead, stepOf, BROWSE, RAW, LISTING } from "../lib/folder_failed_read.mjs";

import { failedWords } from "../lib/at_work_reads.mjs";

function check(r, where) {
  const wrong = [];
  const b = r.before, a = r.after;
  if (!b || !a) return [where + ": the browser was not read before and after"];
  if (!b.open || b.rows.length !== 2) return [where + ": the good listing did not show two folders first (" + JSON.stringify(b.rows) + ")"];
  if (!a.open) return [where + ": the dialog closed on a failed read of a later folder"];
  if (a.rows.length !== 2) wrong.push(where + ": the last good listing was lost: " + JSON.stringify(a.rows) + " listed after the failed read");
  if (a.code[0] !== "/tmp") wrong.push(where + ": the Path row reads " + JSON.stringify(a.code[0]) + " after the failed read, not the last good /tmp");
  if (/EACCES|scandir/.test(a.text)) wrong.push(where + ": it shows the server's raw text (" + JSON.stringify(a.text.slice(0, 120)) + ")");
  else if (!failedWords(a.text)) wrong.push(where + ": it does not say in plain words that the folder could not be read");
  return wrong;
}

const OPEN = `
  const out = await begin();
  await openWizardBrowser(out);
  if (out.noWizard || out.noDialog) return out;
  out.before = await readDialog();
  return out;
`;
const PRESS = `
  const out = await begin();
  await page.locator(DLG + ' button').filter({ hasText: 'zzfake-one' }).first().click();
  await sleep(1500);
  out.after = await readDialog();
  return out;
`;

runCase(() => folderVerdict({
  steps: [{ fake: BROWSE, answer: 200, body: LISTING }, { open: "home" }, stepOf("good", OPEN), { fake: BROWSE, answer: 500, body: RAW }, stepOf("press", PRESS)],
  file: "src/modules/project-creation-wizard/FolderBrowserModal.tsx",
  check,
  heldWords: "a failed read of a later folder kept the two-folder listing and the last good Path and said so in plain words, at 1440 and 390 wide",
}));
