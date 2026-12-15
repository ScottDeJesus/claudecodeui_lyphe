// protects: src/modules/project-creation-wizard/ProjectCreationWizard.tsx, src/modules/project-creation-wizard/FolderBrowserModal.tsx
// writes: none
//
// ESCAPE IN THE WIZARD'S FOLDER BROWSER CLOSES ONLY IT, EVEN AFTER THE WIZARD BEHIND IT REDREW (card c-2728, review round 1). Both dialogs listen
// for Escape on window in the capture phase, in the order they registered; the wizard's stands down only while the browser is still in the
// document. The wizard's onOpenChange is a new function on every render, so its Dialog registers again whenever the wizard redraws and then
// runs AFTER the browser's, which has by then removed the browser: the wizard sees nothing in front and closes too. Here the wizard is opened,
// a GitHub URL typed (the stored-token read is answered 2.5 s late by page.route), Browse folders pressed, and the late token read lets the
// wizard redraw behind the open browser; Escape must then close the browser alone. Nothing is submitted, nothing is written; no model call.
// Browser case at 1440x900 and 390x844.

import { runCase } from "../lib/case.mjs";
import { readings, stepOf, verdict } from "../lib/wizard_keyboard.mjs";

const BODY = String.raw`
  const out = await begin();
  await page.route('**/api/settings/credentials*', async (route) => { await sleep(2500); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ credentials: [{ id: 1, credential_name: 'zzfake', credential_type: 'github_token', is_active: true }] }) }); });
  await page.route('**/api/file-tree/browse-filesystem*', async (route) => { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ path: '/tmp', suggestions: [{ name: 'zzfake-one', path: '/tmp/zzfake-one', type: 'directory' }] }) }); });
  await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
  try { await page.waitForSelector(INPUT, { timeout: 15000 }); } catch (e) { out.noWizard = true; return out; }
  await page.fill(GH, 'https:/' + '/github.com/zzfake/zzfake');
  await page.locator('button[title="Browse folders"]').first().click();
  try { await page.waitForSelector('h3:has-text("Select Folder")', { timeout: 10000 }); } catch (e) { out.noDialog = true; return out; }
  await sleep(3800);
  out.open = await snap('fb');
  await page.keyboard.press('Escape');
  await sleep(900);
  out.after = await snap('fb');
  out.wiz = await snap('wiz');
  return out;
`;

function check(r) {
  const w = [];
  if (r.after.open) w.push("FolderBrowserModal: Escape left the folder browser open");
  if (!r.wiz.open) w.push("ProjectCreationWizard: Escape in the folder browser closed the wizard behind it after the wizard redrew (its Dialog listener re-registered after the browser's)");
  return w;
}

runCase(async () => verdict(
  await readings([{ open: "home" }, stepOf("redraw", BODY)]),
  check,
  "after the wizard redrew behind the open folder browser, Escape closed the browser alone and the wizard stayed open, at 1440 and 390 wide"));
