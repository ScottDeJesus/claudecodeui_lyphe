// protects: src/modules/project-workspace/ProjectSidebarRegion.tsx, src/modules/project-workspace/WorkspaceRail.tsx, src/modules/project-workspace/RailButton.tsx, src/modules/project-workspace/hooks/useRailBadges.ts, src/modules/sidebar/Sidebar.tsx, src/modules/accounts/AccountRailButton.tsx, src/modules/accounts/UsageRings.tsx, src/modules/accounts/AccountPopover.tsx, src/modules/app-switcher/AppSwitcherDock.tsx, src/modules/companion/CompanionDock.tsx
// writes: none
//
// The old views rail (WorkspaceRail) was rendered into the hidden sidebar's rail slot on every page though nobody could see it
// (ProjectSidebarRegion keeps the Sidebar mounted inside a `hidden` region only because it hosts the Settings dialog). With the
// rail removed, the page at 1440x900 and 390x844 must still hold that hidden region with the sidebar in it, the Settings door of
// the screen head must still open the Settings dialog, and no views rail (nav labelled "Views") and no rail account button
// ([data-account-trigger]) may be in the page. Before the cure the rail's nav and its account button stood in the hidden region.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const probe = `async ({page}) => {
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => {
    const aside = document.querySelector('[data-sidebar-region="aside"]');
    return { probe: 'rail-gone', w: innerWidth, h: innerHeight, aside: Boolean(aside), asideKids: aside ? aside.childElementCount : 0,
      railNav: document.querySelectorAll('nav[aria-label="Views"]').length, accountTrigger: document.querySelectorAll('[data-account-trigger]').length };
  });
  const firstVisible = async (loc) => { const n = await loc.count(); for (let i = 0; i < n; i++) { const it = loc.nth(i); if (await it.isVisible()) return it; } return null; };
  let door = await firstVisible(page.getByRole('button', { name: /^Settings( ·|$)/ }));
  let how = door ? 'button' : 'none';
  if (!door) {
    const menus = page.locator('[aria-haspopup="menu"]');
    const n = Math.min(await menus.count(), 8);
    for (let i = 0; i < n && !door; i++) {
      const m = menus.nth(i);
      if (!(await m.isVisible())) continue;
      await m.click();
      await page.waitForTimeout(500);
      door = await firstVisible(page.getByRole('menuitem', { name: /^Settings$/ }));
      if (door) how = 'menu ' + i; else await page.keyboard.press('Escape');
    }
  }
  if (!door) {
    for (const opener of [page.getByRole('button', { name: 'Menu', exact: true }), page.getByRole('button', { name: 'Open menu', exact: true }), page.locator('[data-places-rail-head]')]) {
      const shown = await firstVisible(opener);
      if (!shown) continue;
      await shown.click();
      await page.waitForTimeout(800);
      door = (await firstVisible(page.getByRole('button', { name: 'Settings', exact: true }))) ?? (await firstVisible(page.getByRole('menuitem', { name: /^Settings$/ }))) ?? (await firstVisible(page.getByRole('link', { name: 'Settings', exact: true })));
      if (door) { how = 'places'; break; }
    }
  }
  let dialog = false;
  if (door) { await door.click(); for (let k = 0; k < 40 && !dialog; k++) { await page.waitForTimeout(250); dialog = (await firstVisible(page.getByRole('dialog'))) !== null; } await page.keyboard.press('Escape'); }
  return { ...seen, door: how, dialog };
}`;

const walk = { app: "cloudcli", sizes: ["desktop", "phone"], steps: [{ open: "rnd" }, { step: "rail-gone", run: probe }] };
const WANT = ["1440x900", "390x844"];

function collect(value, out) {
  if (value === null || typeof value !== "object") return out;
  if (value.probe === "rail-gone") { out.push(value); return out; }
  for (const inner of Object.values(value)) collect(inner, out);
  return out;
}

runCase(async () => {
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 200000 });
  const readings = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), readings); } catch { continue; } }
  const bySize = new Map(readings.map((r) => [r.w + "x" + r.h, r]));
  const missing = WANT.filter((size) => !bySize.has(size));
  if (missing.length) return cannotRun("the walk gave no reading at " + missing.join(", ") + " (exit " + ran.status + ", read " + [...bySize.keys()].join(",") + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  const wrong = [];
  let noDoor = [];
  for (const size of WANT) {
    const r = bySize.get(size);
    if (!r.aside) wrong.push(size + ": the hidden sidebar region is gone");
    else if (r.asideKids === 0) wrong.push(size + ": the hidden sidebar region holds no sidebar");
    if (r.railNav > 0) wrong.push(size + ": " + r.railNav + " views rail nav(s) in the page");
    if (r.accountTrigger > 0) wrong.push(size + ": " + r.accountTrigger + " [data-account-trigger] button(s) in the page");
    if (r.door === "none") noDoor.push(size);
    else if (!r.dialog) wrong.push(size + ": the Settings door (" + r.door + ") opened no dialog");
  }
  if (wrong.length) return broken(wrong.join("; "));
  if (noDoor.length) return cannotRun("no visible Settings button or menu item was found at " + noDoor.join(", "));
  return held("at 1440x900 and 390x844 the hidden sidebar stands, Settings opens, and no views rail or account trigger is in the page");
});
