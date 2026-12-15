// protects: src/modules/project-creation-wizard/FolderBrowserModal.tsx, src/modules/project-creation-wizard/WorkspacePathField.tsx
// writes: none
//
// THE WIZARD'S FOLDER BROWSER IS A NAMED DIALOG THAT HOLDS FOCUS, AND ESCAPE CLOSES ONLY IT (card c-2728). FolderBrowserModal was a hand-built
// fixed div that WorkspacePathField mounted with no dialog wrapper: no role, no name, no focus trap. With the wizard opened on
// places:new-project and Browse folders pressed (the folder read answered by the walk's fake): the Select Folder panel must be a role=dialog
// named Select Folder, focus must be inside it on open and after five Tabs and two Shift+Tabs, and Escape must close it while the wizard
// behind stays open with focus inside the wizard. Nothing is chosen, nothing is written; no model call. Browser case at 1440x900 and 390x844.

import { runCase } from "../lib/case.mjs";
import { readings, stepOf, verdict, BROWSE, LISTING } from "../lib/wizard_keyboard.mjs";

const BODY = String.raw`
  const out = await begin();
  await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
  try { await page.waitForSelector(INPUT, { timeout: 15000 }); } catch (e) { out.noWizard = true; return out; }
  await sleep(600);
  await page.locator('button[title="Browse folders"]').first().click();
  try { await page.waitForSelector('h3:has-text("Select Folder")', { timeout: 10000 }); } catch (e) { out.noDialog = true; return out; }
  await sleep(1200);
  out.open = await snap('fb');
  out.tabs = [];
  for (let i = 0; i < 5; i++) { await page.keyboard.press('Tab'); await sleep(120); out.tabs.push(await snap('fb')); }
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Shift+Tab'); await sleep(120); out.tabs.push(await snap('fb')); }
  await page.keyboard.press('Escape');
  await sleep(900);
  out.after = await snap('fb');
  out.wiz = await snap('wiz');
  return out;
`;

const F = "FolderBrowserModal/WorkspacePathField";
function check(r) {
  const o = r.open, w = [];
  if (!/dialog/.test(o.role || "")) w.push(F + ": the Select Folder panel has no role=dialog (role " + JSON.stringify(o.role) + ")");
  if (!/Select Folder/i.test(o.name || "")) w.push(F + ": the panel's name is " + JSON.stringify(o.name) + ", not Select Folder");
  if (!o.inside) w.push(F + ": on open focus is on " + o.active + ", outside the folder browser");
  const left = r.tabs.filter((t) => !t.inside);
  if (left.length) w.push(F + ": Tab or Shift+Tab left the folder browser " + left.length + " of " + r.tabs.length + " times (to " + left[0].active + ")");
  if (r.after.open) w.push(F + ": Escape left the folder browser open");
  else if (!r.wiz.open) w.push(F + ": Escape closed the wizard behind it too");
  else if (!r.wiz.inside) w.push(F + ": after Escape focus is on " + r.wiz.active + ", outside the wizard");
  return w;
}

runCase(async () => verdict(
  await readings([{ fake: BROWSE, answer: 200, body: LISTING }, { open: "home" }, stepOf("browser", BODY)]),
  check,
  "the folder browser was a role=dialog named Select Folder, held focus through five Tabs and two Shift+Tabs, and Escape closed it alone with focus left inside the wizard, at 1440 and 390 wide"));
