// protects: /home/lyphe/.claude/hooks/web_walk/node/checks/tap.mjs, src/shared/constants.ts, src/modules/project-workspace/PlacesMenu.tsx
// writes: none
//
// A screen head's presses (HEAD_PRESS, src/shared/constants.ts) are drawn 28 px under a finger and caught at 44 by an absolute
// ::before grown 8 px past the box. web-walk's tap check (checks/tap.mjs) must read that catch as the press's hit box, or it
// files the same 28x28 Home and Menu card on every screen head; and it must still name a 28 px press with no catch. The case
// runs the check's own run() on a page it opened at 390x844 as a touch variant, after adding two 28 px buttons of its own (one
// bare, one with HEAD_PRESS's -8 px ::before); it hit-tests the head presses itself (elementFromPoint walked out from the
// centre on both axes). At 1440x900 the same run answers skipped "no touch". Nothing is pressed or written.

import { pathToFileURL } from "node:url";

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const TAP = "/home/lyphe/.claude/hooks/web_walk/node/checks/tap.mjs";
const MARKS = ["data-hoop-row", "data-hoop-row-state", "data-place"]; // walk/screens.toml [app] mark
const FINGER_PX = 43.5;
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };
const API_STRIP = '[role="tablist"][aria-label="API services"]';
const HEAD = '[class*="finger:before:-inset-2"]'; // HEAD_PRESS's catch, as its class list spells it
const BARE = "case bare press";
const CAUGHT = "case caught press";
const WAIT_MS = 20000;

const shown = (locator) => locator.isVisible().catch(() => false);

/** The API view: the Menu press brings the rail out where it is hidden (a phone's drawer), Insights is picked, its strip turned to Spend. */
async function openApi(page) {
  const menu = page.getByRole("button", { name: "Menu", exact: true }).first();
  const place = page.locator('[data-place-name="insights"]').first();
  await menu.or(place).first().waitFor({ state: "visible", timeout: 30000 }).catch(() => undefined);
  if (!(await shown(place)) && (await shown(menu))) await menu.click();
  await place.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
  if (!(await shown(place))) return false;
  await place.click();
  const faces = page.locator('[data-place-strip="insights"]').first();
  await faces.waitFor({ state: "visible", timeout: WAIT_MS }).catch(() => undefined);
  if (!(await shown(faces))) return false;
  await faces.getByRole("tab", { name: "Spend", exact: false }).first().click({ timeout: WAIT_MS }).catch(() => undefined);
  return page.locator(API_STRIP).first().waitFor({ state: "visible", timeout: WAIT_MS }).then(() => true, () => false);
}

const named = (offenders, label) => offenders.find((o) => o.name === label || String(o.name).startsWith(label + " "));

runCase(async (t) => {
  const tap = await import(pathToFileURL(TAP).href);
  const fails = [];

  const phone = await withPage(t, { viewport: PHONE });
  if (!(await openApi(phone))) return cannotRun("the API view did not draw at 390x844 through Menu > Insights > Spend — the way in moved, not a finding");
  // A press covered at its centre is not the one a finger meets there and is skipped; a walk that runs off the screen counts as
  // reaching (a finger pressed at the screen's edge lands there), so a press 4 px under the top is not short for the 4 px above.
  const heads = await phone.evaluate((sel) => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    return [...document.querySelectorAll(sel)].filter((c) => c.getClientRects().length > 0 && c.getBoundingClientRect().top < 160).map((c) => {
      const r = c.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      const owns = (el) => Boolean(el) && (el === c || c.contains(el));
      if (!owns(document.elementFromPoint(x, y))) return null;
      const reach = (dx, dy) => {
        for (let n = 0; ; n += 1) {
          const px = x + dx * (n + 1);
          const py = y + dy * (n + 1);
          if (px < 0 || py < 0 || px >= W || py >= H) return Math.max(n, 22);
          if (n >= 60 || !owns(document.elementFromPoint(px, py))) return n;
        }
      };
      return { name: c.getAttribute("aria-label") || c.getAttribute("title") || c.textContent.trim(), drawn: Math.round(r.width) + "x" + Math.round(r.height), across: reach(-1, 0) + reach(1, 0) + 1, down: reach(0, -1) + reach(0, 1) + 1 };
    }).filter(Boolean);
  }, HEAD);
  if (heads.length < 2) return broken("constants.ts HEAD_PRESS: the API view's head at 390x844 draws " + heads.length + " press(es) carrying the catch class, not Home and Menu");
  const uncaught = heads.filter((h) => h.across < FINGER_PX || h.down < FINGER_PX);
  if (uncaught.length > 0) fails.push("constants.ts HEAD_PRESS under a finger: " + uncaught.map((h) => h.name + " " + h.across + "x" + h.down).join(", "));

  await phone.evaluate(({ bare, caught }) => {
    const style = document.createElement("style");
    style.textContent = ".case-press{position:fixed;top:420px;width:28px;height:28px;padding:0;border:0;background:#c00;color:#fff;font-size:10px;z-index:2147483647}.case-press--caught::before{content:'';position:absolute;inset:-8px}";
    document.head.appendChild(style);
    const add = (label, left, extra) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "case-press" + extra;
      b.style.left = left + "px";
      b.setAttribute("aria-label", label);
      b.textContent = "x";
      document.body.appendChild(b);
    };
    add(bare, 40, "");
    add(caught, 200, " case-press--caught");
  }, { bare: BARE, caught: CAUGHT });
  const found = await tap.run(phone, { variant: { size: { touch: true } }, app: { tapMin: 44, mark: MARKS }, scope: null });
  const offenders = found.offenders ?? [];
  const headNamed = heads.map((h) => named(offenders, h.name)).filter(Boolean);
  if (headNamed.length > 0) fails.push("tap.mjs names " + [...new Set(headNamed.map((o) => o.name + " " + ((o.why.match(/\d+x\d+/) || [""])[0])))].join(", "));
  const caughtNamed = named(offenders, CAUGHT);
  if (caughtNamed) fails.push("tap.mjs names the ::before-caught 28px press " + ((caughtNamed.why.match(/\d+x\d+/) || [""])[0]));
  if (!named(offenders, BARE)) fails.push("tap.mjs no longer names a bare 28 px press (" + offenders.length + " offenders, " + found.counted + " counted)");

  const desk = await withPage(t, { viewport: DESK });
  if (!(await openApi(desk))) return cannotRun("the API view did not draw at 1440x900 — the way in moved, not a finding");
  const deskRun = await tap.run(desk, { variant: { size: { touch: false } }, app: { tapMin: 44, mark: MARKS }, scope: null });
  if (deskRun.ok !== true || deskRun.skipped !== "no touch") fails.push("tap.mjs at 1440x900 as a mouse variant answered ok " + deskRun.ok + ", skipped " + JSON.stringify(deskRun.skipped));

  if (fails.length > 0) return broken(fails.join("; "));
  return held("at 390x844 " + heads.map((h) => h.name + " drawn " + h.drawn + " catches " + h.across + "x" + h.down).join(", ") + "; tap.mjs names neither nor the caught press, names the bare one (" + named(offenders, BARE).why + "); desk skipped no touch");
});
