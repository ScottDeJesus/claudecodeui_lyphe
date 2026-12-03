// protects: src/modules/app-switcher/AppSwitcherLayer.tsx, src/modules/app-switcher/AppPane.tsx, src/modules/project-workspace/WorkspaceFrame.tsx, src/modules/project-workspace/ProjectMainRegion.tsx, src/modules/project-workspace/PlacesMenu.tsx
// writes: none
//
// Card "On a phone, an opened app covers the whole screen and there is no way back out". At 1440x900 and 390x844 the signed-in
// app opens Restorly from the places' Apps list. With its pane up, the case looks for a press ON TOP (elementFromPoint at its
// centre lands on it, not on the app's frame) that leads to a reachable "Close app": at a desk the rail stands beside the layer;
// on a phone the menu press must stand above the layer and open the places drawer. Every press is a mouse press at the centre,
// so a press under the layer hits the frame instead. Close app must take the pane away. The source is read too: AppPane.tsx and
// AppSwitcherLayer.tsx must no longer name a FAB as the way out (it was removed, WorkspaceFrame.tsx), and ProjectMainRegion.tsx's
// phone menu press must no longer call setSidebarOpen(true), a drawer never drawn. A BROKEN line names each file that fails.
// Opening an application is browser state only (which apps are open is never stored), so nothing is written.

import fs from "node:fs";
import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;

const probe = String(async ({ page }) => {
  const vp = page.viewportSize();
  const out = { probe: "app-way-out", w: vp.width, h: vp.height, stage: "start" };
  await page.waitForTimeout(1500);
  const first = async (locs) => { for (const loc of locs) { const n = await loc.count(); for (let i = 0; i < n; i++) { const it = loc.nth(i); if (await it.isVisible()) return it; } } return null; };
  const menu = await first([page.locator("[data-places-menu]")]);
  if (menu) { await menu.click(); await page.waitForTimeout(900); }
  out.openedPlacesBy = menu ? "menu" : "rail";
  const apps = await first([page.getByRole("button", { name: /^Apps$/ }), page.getByRole("link", { name: /^Apps$/ }), page.getByRole("menuitem", { name: /^Apps$/ }), page.getByText(/^Apps$/)]);
  if (!apps) { out.stage = "no Apps press in the places"; return out; }
  await apps.click();
  await page.waitForTimeout(1500);
  const list = (await first([page.getByRole("dialog")])) ?? page;
  const row = await first([list.getByRole("button", { name: /restorly/i }), list.getByRole("link", { name: /restorly/i }), list.getByRole("option", { name: /restorly/i }), list.getByRole("menuitem", { name: /restorly/i }), list.getByText(/restorly/i)]);
  out.rowIn = list === page ? "page" : "dialog";
  if (!row) { out.stage = "no Restorly row in the Apps list"; return out; }
  await row.click();
  await page.waitForSelector("[data-pane-side]", { timeout: 15000 }).catch(() => null);
  await page.waitForTimeout(2500);
  // Whatever list or drawer the opening left standing is put away, so the case starts from the app alone.
  for (let i = 0; i < 2; i++) {
    const onPane = await page.evaluate(() => { const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return Boolean(hit && hit.closest("[data-pane-side]")); });
    if (onPane) break;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
  }
  const look = () => page.evaluate(() => {
    const centre = (el) => { const r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return null; return { x: Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), y: Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1) }; };
    const onTop = (el) => { const c = centre(el); if (!c) return null; const hit = document.elementFromPoint(c.x, c.y); return hit && (hit === el || el.contains(hit)) ? c : null; };
    const said = (el) => ((el.getAttribute("aria-label") || "") + " " + (el.textContent || "")).trim();
    const presses = [...document.querySelectorAll("button,[role=button],a[href]")];
    const reach = presses.filter((el) => onTop(el));
    const close = reach.find((el) => /(^|\s)Close app(\s|$)/.test(said(el)));
    const opener = [...document.querySelectorAll("[data-places-menu],[data-places-rail-head]")].concat(presses.filter((el) => /^(Menu|Open menu|Places)$/.test((el.getAttribute("aria-label") || "").trim()))).find((el) => onTop(el));
    const menus = [...document.querySelectorAll("[data-places-menu]")].map((el) => { const c = centre(el); if (!c) return "off-screen"; const hit = document.elementFromPoint(c.x, c.y); return hit === el || el.contains(hit) ? "on top" : "covered by " + (hit ? hit.tagName + "." + String(hit.className).slice(0, 30) : "nothing"); });
    const hitC = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    return { panes: document.querySelectorAll("[data-pane-side]").length, centreOnPane: Boolean(hitC && hitC.closest("[data-pane-side]")), reachable: reach.length, menus,
      close: close ? onTop(close) : null, opener: opener ? { at: onTop(opener), what: opener.hasAttribute("data-places-menu") ? "menu press" : opener.hasAttribute("data-places-rail-head") ? "rail head" : said(opener).slice(0, 30) } : null };
  });
  const up = await look();
  Object.assign(out, { stage: "app up", panes: up.panes, centreOnPane: up.centreOnPane, reachable: up.reachable, menus: up.menus });
  if (!up.panes) return out;
  let close = up.close;
  out.way = close ? "Close app on top beside the app" : "none";
  if (!close && up.opener) {
    out.way = "via " + up.opener.what;
    await page.mouse.click(up.opener.at.x, up.opener.at.y);
    await page.waitForTimeout(1000);
    close = (await look()).close;
  }
  out.closeReached = Boolean(close);
  if (close) {
    await page.mouse.click(close.x, close.y);
    await page.waitForTimeout(1500);
    out.panesAfter = (await look()).panes;
  }
  out.stage = "done";
  return out;
});

const walk = { app: "cloudcli", sizes: ["desktop", "phone"], steps: [{ open: "home" }, { step: "app-way-out", run: probe }] };
const WANT = ["1440x900", "390x844"];

function collect(value, out) {
  if (value === null || typeof value !== "object") return out;
  if (value.probe === "app-way-out") { out.push(value); return out; }
  for (const inner of Object.values(value)) collect(inner, out);
  return out;
}

function source(rel) { return fs.readFileSync(ROOT + rel, "utf8"); }

runCase(async () => {
  const wrong = [];
  if (/\bFAB\b/.test(source("src/modules/app-switcher/AppPane.tsx"))) wrong.push("AppPane.tsx still says the FAB is the way out of a pane, and that button is gone");
  if (/\bFAB\b/.test(source("src/modules/app-switcher/AppSwitcherLayer.tsx"))) wrong.push("AppSwitcherLayer.tsx still says the FAB stays above the layer, and that button is gone");
  if (/setSidebarOpen\(\s*true\s*\)/.test(source("src/modules/project-workspace/ProjectMainRegion.tsx"))) wrong.push("ProjectMainRegion.tsx: the phone menu press still calls setSidebarOpen(true), a drawer that is never drawn");
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 240000 });
  const readings = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), readings); } catch { continue; } }
  const bySize = new Map(readings.map((r) => [r.w + "x" + r.h, r]));
  const missing = WANT.filter((size) => !bySize.has(size));
  if (missing.length) return cannotRun("the walk gave no reading at " + missing.join(", ") + " (exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  for (const size of WANT) {
    const r = bySize.get(size);
    if (r.stage !== "app up" && r.stage !== "done") return cannotRun(size + ": Restorly could not be opened (" + r.stage + ")");
    if (!r.panes) return cannotRun(size + ": Restorly was pressed but no pane came up");
    if (!r.closeReached) wrong.push(size + ": with Restorly up no press on top leads to Close app (" + r.reachable + " presses on top, menu press " + (r.menus.join("/") || "absent") + ", tried " + r.way + ") — AppSwitcherLayer.tsx covers the menu press and WorkspaceFrame.tsx gives the phone no way out");
    else if (r.panesAfter > 0) wrong.push(size + ": Close app (" + r.way + ") left " + r.panesAfter + " pane(s) up — WorkspaceFrame.tsx");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 900));
  return held("at 1440x900 and 390x844 a press on top of Restorly leads to Close app, which closes it; no FAB is named as the way out and no setSidebarOpen(true) is left");
});
