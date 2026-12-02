// protects: src/shared/ui/verve/astrolabe.css
// writes: none
//
// The kit's Rule (.ast-hrule) draws its hairline (.ast-hrule-line) in from its start when it arrives. The draw must never
// paint the line past the Rule's own box: a line that runs past it crosses the column's gutter and, near a scrolling
// pane's edge, gives the pane sideways room for a moment (card: the Rule line passes its box while it draws in). The cure
// may be either of the two the card names — the Rule's box clips its line, or the line draws on a curve that never passes
// its end — so the case measures what is painted: the line's right edge, cut to any clip between it and its Rule, against
// the Rule's right edge.
//
// Reduced motion is turned off for the page (a walk browser's reduce setting swaps the draw for a fade). On the Analytics
// panel, at 1440x900 and at 390x844, every drawn Rule's draw-in animation is paused and seeked through its whole timing in
// small steps, reading the boxes at each step: no race with the frame clock, the same answer every run. The line must also
// still start from nothing and rest exactly as wide as its column, so a cure that drops the draw or leaves it short shows.
import { broken, held, runCase, CannotRun } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const PLACE = "src/shared/ui/verve/astrolabe.css (.ast-hrule / .ast-hrule-line)";
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const STEPS = 208;
const SLACK_PX = 0.5;
const SHELL_LIMIT_MS = 30000;
const SETTLE_MS = 1500;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shown = (locator) => locator.isVisible().catch(() => false);

async function until(check, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) return null;
    await sleep(100);
  }
}

/** Pick one place of the rail: the Menu press brings the rail out where it is hidden (a phone's drawer), a press picks it. */
async function pickPlace(page, id, arrived) {
  const menu = page.getByRole("button", { name: "Menu", exact: true }).first();
  const place = page.locator("[data-place-name=\"" + id + "\"]").first();
  await menu.or(place).first().waitFor({ state: "visible", timeout: SHELL_LIMIT_MS }).catch(() => undefined);
  if (!(await shown(place)) && (await shown(menu))) await menu.click();
  await place.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
  if (!(await shown(place))) return false;
  await place.click();
  if (await until(arrived, 5000)) return true;
  if (await shown(place)) await place.click();
  return Boolean(await until(arrived, 10000));
}

/** The rail's Insights place, then its Analytics tab (Analytics sits beside Today and Spend there, no longer a place of its own). */
async function pickAnalytics(page) {
  if (!(await pickPlace(page, "insights", () => true))) return false;
  const tab = page.getByRole("tab", { name: /^Analytics/ }).first();
  if (!(await tab.waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false))) return false;
  await tab.click();
  for (let i = 0; i < 20; i += 1) {
    const selected = await tab.getAttribute("aria-selected");
    if (selected === "true" || selected === null) return true;
    await sleep(250);
  }
  return false;
}

/** In the page: every drawn Rule's line seeked through its draw-in; how far past its Rule box it paints at worst. */
function seekEveryRule(steps) {
  const rows = [];
  const lines = [...document.querySelectorAll(".ast-hrule .ast-hrule-line")].filter((l) => l.offsetWidth > 0);
  lines.forEach((line, index) => {
    const rule = line.closest(".ast-hrule");
    const label = (rule.querySelector(".ast-hrule-label")?.textContent || "").trim().slice(0, 40) || "unlabelled #" + (index + 1);
    const draws = line.getAnimations().filter((a) => (a.effect?.getKeyframes?.() || []).some((k) => "transform" in k));
    if (draws.length === 0) { rows.push({ label, noDraw: true }); return; }
    const anim = draws[0];
    const end = anim.effect.getComputedTiming().endTime;
    const clips = [];
    for (let el = line.parentElement; el; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (cs.overflowX !== "visible" || /paint|strict|content/.test(cs.contain) || cs.clipPath !== "none") clips.push(el);
      if (el === rule) break;
    }
    anim.pause();
    let past = -Infinity, at = 0, startW = 0, restW = 0;
    for (let s = 0; s <= steps; s += 1) {
      const t = (end * s) / steps;
      anim.currentTime = t;
      const lr = line.getBoundingClientRect();
      let right = lr.right;
      for (const c of clips) right = Math.min(right, c.getBoundingClientRect().right - parseFloat(getComputedStyle(c).borderRightWidth || "0"));
      const over = right - rule.getBoundingClientRect().right;
      if (over > past) { past = over; at = t; }
      if (s === 0) startW = lr.width;
      if (s === steps) restW = lr.width;
    }
    anim.currentTime = end;
    rows.push({ label, past, at: Math.round(at), end: Math.round(end), startW, restW, column: line.offsetWidth });
  });
  return rows;
}

async function measure(t, viewport) {
  const size = viewport.width + "x" + viewport.height;
  const page = await withPage(t, { viewport });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  if (await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)) {
    throw new CannotRun("at " + size + " the page still reports prefers-reduced-motion: reduce — never a finding");
  }
  const asked = [];
  page.on("response", (res) => {
    try { if (new URL(res.url()).pathname.startsWith("/api/analytics")) asked.push(res.status()); } catch { /* not a URL */ }
  });
  if (!(await pickAnalytics(page))) {
    throw new CannotRun("at " + size + " the rail's Insights place and its Analytics tab could not be picked — the rail is another case's promise");
  }
  const anyRule = page.locator(".ast-hrule .ast-hrule-line").first();
  if (!(await anyRule.waitFor({ state: "visible", timeout: 15000 }).then(() => true, () => false))) {
    throw new CannotRun("at " + size + " the Analytics panel drew no kit Rule to measure");
  }
  await sleep(SETTLE_MS);
  return { size, rows: await page.evaluate(seekEveryRule, STEPS) };
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  for (const viewport of SIZES) {
    const { size, rows } = await measure(t, viewport);
    let worst = -Infinity;
    for (const r of rows) {
      if (r.noDraw) { wrong.push(size + " '" + r.label + "' line has no draw-in on transform with motion on"); continue; }
      worst = Math.max(worst, r.past);
      if (r.past > SLACK_PX) wrong.push(size + " '" + r.label + "' line paints " + r.past.toFixed(1) + " px past its Rule box at " + r.at + " of " + r.end + " ms");
      if (r.startW > 1) wrong.push(size + " '" + r.label + "' line starts " + r.startW.toFixed(1) + " px wide, not from nothing");
      if (Math.abs(r.restW - r.column) > 1) wrong.push(size + " '" + r.label + "' line rests " + r.restW.toFixed(1) + " px wide on a " + r.column + " px column");
    }
    said.push(rows.length + " Rules at " + size + " (worst " + (rows.length ? worst.toFixed(1) : "n/a") + " px)");
  }
  if (wrong.length > 0) {
    const shownWrong = wrong.slice(0, 6).join("; ") + (wrong.length > 6 ? "; and " + (wrong.length - 6) + " more" : "");
    return broken(PLACE + ": " + shownWrong);
  }
  return held("with motion on, every Rule seeked through its draw-in stays inside its Rule box, starts from nothing and rests on its column: " + said.join(", "));
});
