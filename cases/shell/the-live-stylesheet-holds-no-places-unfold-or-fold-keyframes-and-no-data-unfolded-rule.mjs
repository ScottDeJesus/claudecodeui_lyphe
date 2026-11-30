// protects: src/modules/project-workspace/places/places.css, src/modules/project-workspace/PlacesMenu.tsx, src/modules/project-workspace/places/PlacesDial.tsx
// writes: none
// The wheel's unfolding gone from places.css with the wheel. On the live dev app, signed in once, at 1440x900 and then at
// 390x844: the page is loaded again and, once a places dial is drawn, every rule of every stylesheet the page holds is read
// (media and supports blocks included). No keyframes may be named places-unfold or places-fold, and no selector may name
// data-unfolded or data-unfold (only the retired wheel set them, with its --unfold-x/y/s); the .places-dial-ring/ticks/core/
// bead/here rules must still be there, and the drawn dial's first ring must read fill none. One page walks both sizes. Nothing
// is written.
import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const WHEEL = /data-unfolded|data-unfold\b|\[data-unfold/;
const DIAL = /\.places-dial-(ring|ticks|core|bead|here)\b/;
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const SHELL_LIMIT_MS = 30000;
const DIAL_LIMIT_MS = 12000;

// The first drawn places dial on the page, its rings, ticks and core counted; null while none is drawn.
function drawnDial() {
  for (const svg of document.querySelectorAll("svg.places-dial")) {
    const box = svg.getBoundingClientRect();
    if (box.width < 4 || box.height < 4) continue;
    const style = getComputedStyle(svg);
    if (style.visibility === "hidden" || style.display === "none") continue;
    const ring = svg.querySelector(".places-dial-ring");
    return {
      rings: svg.querySelectorAll(".places-dial-ring").length,
      ticks: svg.querySelectorAll(".places-dial-ticks").length,
      core: svg.querySelectorAll(".places-dial-core").length,
      ringFill: ring ? getComputedStyle(ring).fill : null,
      w: Math.round(box.width),
    };
  }
  return null;
}

// Reload at this size and wait for the shell, then for a drawn dial. { cannot } when the shell never drew.
async function reloadAndFindDial(page, at) {
  await page.reload({ waitUntil: "domcontentloaded" });
  const shell = page.getByRole("button", { name: "Menu", exact: true }).or(page.locator("[data-place-name]")).first();
  await shell.waitFor({ state: "visible", timeout: SHELL_LIMIT_MS }).catch(() => undefined);
  if (!(await shell.isVisible().catch(() => false))) return { cannot: at + ": the reloaded page drew neither the Menu button nor a place at " + page.url() };
  const handle = await page.waitForFunction(drawnDial, null, { timeout: DIAL_LIMIT_MS }).catch(() => null);
  return { dial: handle ? await handle.jsonValue() : null };
}

// Every selector and keyframes name of every readable sheet, and how many sheets would not be read.
function sheetRules() {
  const names = [];
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.selectorText) names.push(rule.selectorText);
      if (rule.type === 7 && rule.name) names.push("@keyframes " + rule.name);
      if (rule.cssRules && rule.type !== 7) walk(rule.cssRules);
    }
  };
  let unreadable = 0;
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules); } catch { unreadable += 1; }
  }
  return { names, unreadable, sheets: document.styleSheets.length };
}

async function atSize(page, viewport) {
  const at = viewport.width + "x" + viewport.height;
  await page.setViewportSize(viewport);
  const found = await reloadAndFindDial(page, at);
  if (found.cannot) return found;
  const dial = found.dial;
  const rules = await page.evaluate(sheetRules);
  const wheel = rules.names.filter((n) => WHEEL.test(n) || /^@keyframes places-(unfold|fold)$/.test(n));
  const dialRules = rules.names.filter((n) => DIAL.test(n)).length;
  const faults = [];
  if (wheel.length) faults.push(wheel.length + " unfold rules still held, first " + wheel.slice(0, 4).join(" , "));
  if (!dialRules) faults.push("no .places-dial-* rule is held");
  if (!dial) faults.push("no places dial was drawn");
  else if (dial.ringFill !== "none") faults.push("the dial ring reads fill " + dial.ringFill + ", not none");
  const seen = rules.names.length + " rules read from " + rules.sheets + " sheets (" + rules.unreadable + " unreadable)";
  if (faults.length) return { bad: at + ": " + faults.join("; ") + "; " + seen };
  return { good: at + ": 0 unfold rules, " + dialRules + " dial rules, ring fill none; " + seen };
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: SIZES[0] });
  const bad = [];
  const good = [];
  for (const viewport of SIZES) {
    const r = await atSize(page, viewport);
    if (r.cannot) return cannotRun(r.cannot);
    if (r.bad) bad.push(r.bad); else good.push(r.good);
  }
  if (bad.length) return broken(bad.join(" | "));
  return held(good.join(" | "));
});
