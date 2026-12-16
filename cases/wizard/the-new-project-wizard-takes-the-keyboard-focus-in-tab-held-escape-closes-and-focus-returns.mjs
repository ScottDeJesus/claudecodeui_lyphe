// protects: src/modules/project-creation-wizard/ProjectCreationWizard.tsx
// writes: none
//
// THE NEW PROJECT WIZARD TAKES THE KEYBOARD (card c-2728). The wizard was a hand-built fixed div: on open focus stayed on the page behind,
// Tab walked that page's presses under the dimmer, Escape closed nothing, and the panel had no dialog role or name. With a press on the page
// holding focus and the wizard opened on places:new-project: the panel (the ancestor of the Workspace Path field) must be a role=dialog named
// Create New Project, focus must be inside it on open and after each of five Tabs and two Shift+Tabs, Escape must close it, and focus must
// then be back on the press that held it. Nothing is submitted, nothing is written; no model call. Browser case at 1440x900 and 390x844.

import { runCase } from "../lib/case.mjs";
import { readings, stepOf, verdict } from "../lib/wizard_keyboard.mjs";

const BODY = String.raw`
  const out = await begin();
  out.trig = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled; });
    if (!b) return false;
    b.focus(); window.__trig = b;
    return document.activeElement === b;
  });
  if (!out.trig) { out.noTrigger = true; return out; }
  await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
  try { await page.waitForSelector(INPUT, { timeout: 15000 }); } catch (e) { out.noWizard = true; return out; }
  await sleep(900);
  out.open = await snap('wiz');
  out.tabs = [];
  for (let i = 0; i < 5; i++) { await page.keyboard.press('Tab'); await sleep(120); out.tabs.push(await snap('wiz')); }
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Shift+Tab'); await sleep(120); out.tabs.push(await snap('wiz')); }
  await page.keyboard.press('Escape');
  await sleep(900);
  out.after = await snap('wiz');
  out.back = await page.evaluate(() => {
    const t = window.__trig;
    if (!t || !t.isConnected) return { gone: true };
    const a = document.activeElement;
    return { ok: a === t, on: a ? a.tagName + ' ' + ((a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 24)) : null };
  });
  return out;
`;

const F = "ProjectCreationWizard";
function check(r) {
  const o = r.open, w = [];
  if (!o.open) return [F + ": no wizard panel was found to read"];
  if (!/dialog/.test(o.role || "")) w.push(F + ": the panel has no role=dialog (role " + JSON.stringify(o.role) + ")");
  if (!/Create New Project/i.test(o.name || "")) w.push(F + ": the panel's name is " + JSON.stringify(o.name) + ", not the title Create New Project");
  if (!o.inside) w.push(F + ": on open focus is on " + o.active + ", outside the wizard");
  const left = r.tabs.filter((t) => !t.inside);
  if (left.length) w.push(F + ": Tab or Shift+Tab left the wizard " + left.length + " of " + r.tabs.length + " times (to " + left[0].active + ")");
  if (r.after.open) w.push(F + ": Escape left the wizard open");
  else if (r.back.gone) w.push(F + ": the press that held focus left the page");
  else if (r.back.ok === false) w.push(F + ": after Escape focus is on " + r.back.on + ", not on the press that held it");
  return w;
}

runCase(async () => verdict(
  await readings([{ fake: "/api/file-tree/browse-filesystem*", answer: 200, body: { path: "/tmp", suggestions: [] } }, { open: "home" }, stepOf("keys", BODY)]),
  check,
  "the wizard was a role=dialog named Create New Project, held focus through five Tabs and two Shift+Tabs, closed on Escape and gave focus back to the press that held it, at 1440 and 390 wide"));
