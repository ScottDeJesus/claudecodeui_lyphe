// protects: src/shared/ui/SegmentedControl.tsx, src/shared/ui/verve/data.css, src/modules/analytics/AnalyticsPanel.tsx, src/modules/analytics/sections/code-mode/CodeModeSection.tsx, src/modules/analytics/sections/code-mode/CodeModeTrend.tsx, src/modules/analytics/sections/code-mode/CodeModeCompare.tsx, src/modules/analytics/sections/outcomes/OutcomesSection.tsx, src/modules/rnd/RndPanel.tsx, src/modules/kanban/dashboard/BugDashboard.tsx
// writes: none
// The shared SegmentedControl holds every label whole wherever it stands. On the live dev app, at 390x844 and then at
// 1440x900: Insights > Analytics (the head's section and window trays — AnalyticsPanel; Code Mode's kind tray —
// CodeModeSection; its day-by-day measure tray — CodeModeTrend; its by-kind and by-model measure trays — CodeModeCompare),
// then Cost per outcome (the rate tray — OutcomesSection), then Autopilot > R&D (the views tray — RndPanel), then
// Autopilot > Bugs > Dashboard (the scope and window trays — BugDashboard). Each option of each visible tray is measured:
// its label is cut when its text overflows it (the ellipsis) or runs past its option's box; an option off the screen counts
// only when its tray does not scroll; on the phone each option must catch a finger (44x44). Every failing place is named,
// and the shared tray (SegmentedControl.tsx, data.css) with them. Nothing is written: the live reads are only drawn.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const SIZES = [
  { name: "390x844", width: 390, height: 844, phone: true },
  { name: "1440x900", width: 1440, height: 900, phone: false },
];
const FINGER_PX = 44;
const SHELL_LIMIT_MS = 30000;
const DRAW_LIMIT_MS = 30000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shown = (locator) => locator.isVisible().catch(() => false);

async function until(check, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) return null;
    await sleep(150);
  }
}

/** Pick one place of the rail: the Menu press brings the rail out where it is hidden (on a phone, as a drawer), a press picks the place, a second if the first did not arrive. */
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

const anyVisible = (locator) => locator.evaluateAll((groups) => groups.some((g) => g.getClientRects().length > 0));

/** Every visible tray the locator finds (with its sibling trays when siblings is set), each option measured. */
function measure(locator, siblings = false) {
  return locator.evaluateAll((found, wide) => {
    const groups = [];
    for (const g of found) {
      const set = wide && g.parentElement ? [...g.parentElement.querySelectorAll(':scope > [role="radiogroup"]')] : [g];
      for (const each of set) if (!groups.includes(each)) groups.push(each);
    }
    const vw = document.documentElement.clientWidth;
    return groups.filter((g) => g.getClientRects().length > 0).map((g) => {
      const scrolls = /auto|scroll/.test(getComputedStyle(g).overflowX) && g.scrollWidth > g.clientWidth + 1;
      const options = [...g.querySelectorAll('[role="radio"]')].map((o) => {
        const l = o.querySelector(".vv-segmented__label") ?? o;
        const ob = o.getBoundingClientRect();
        const lb = l.getBoundingClientRect();
        return {
          text: (l.textContent ?? "").trim(),
          cut: l.scrollWidth > l.clientWidth + 1 || lb.right > ob.right + 1 || lb.left < ob.left - 1,
          w: Math.round(ob.width),
          h: Math.round(ob.height),
          off: ob.left < -1 || ob.right > vw + 1,
        };
      });
      return { name: g.getAttribute("aria-label") ?? "", scrolls, options };
    });
  }, siblings);
}

/** The failures of one place's trays at one size, each a phrase naming the place. */
function judge(file, size, trays, fails, counts) {
  if (trays.length === 0) {
    fails.push(file + " at " + size.name + ": no tray drew");
    return;
  }
  for (const tray of trays) {
    counts.trays += 1;
    const head = file + " \"" + tray.name + "\" at " + size.name;
    const cut = tray.options.filter((o) => o.cut).map((o) => o.text);
    if (cut.length) fails.push(head + " cuts " + JSON.stringify(cut));
    if (!tray.scrolls) {
      const off = tray.options.filter((o) => o.off).map((o) => o.text);
      if (off.length) fails.push(head + " puts " + JSON.stringify(off) + " off the screen in a tray that does not scroll");
    }
    if (size.phone) {
      const small = tray.options.filter((o) => o.w < FINGER_PX - 0.5 || o.h < FINGER_PX - 0.5).map((o) => o.text + " " + o.w + "x" + o.h);
      if (small.length) fails.push(head + " draws options under 44 px: " + small.join(", "));
      for (const o of tray.options) counts.minPhone = Math.min(counts.minPhone, o.w, o.h);
    }
  }
}

async function walkSize(t, size, fails, counts) {
  const page = await withPage(t, { viewport: { width: size.width, height: size.height } });
  const insights = page.locator('[data-place-strip="insights"]').first();
  if (!(await pickPlace(page, "insights", () => shown(insights)))) return "at " + size.name + " the rail's Insights place drew no strip — the way in moved, not a finding";
  await insights.getByRole("tab", { name: "Analytics", exact: true }).click();
  const head = page.locator('[data-analytics-panel] header [role="radiogroup"]');
  if (!(await until(() => anyVisible(head), DRAW_LIMIT_MS))) return "at " + size.name + " Insights > Analytics drew no head trays — the way in moved, not a finding";
  const codeMode = head.first().getByRole("radio", { name: "Code Mode", exact: true });
  if ((await codeMode.getAttribute("aria-checked")) !== "true") await codeMode.click();
  const trend = page.locator('[data-code-mode-trend] [role="radiogroup"]');
  await until(() => anyVisible(trend), DRAW_LIMIT_MS);
  await sleep(800);
  judge("AnalyticsPanel.tsx", size, await measure(head), fails, counts);
  judge("CodeModeSection.tsx", size, await measure(page.locator('[data-code-mode-kind] [role="radiogroup"]')), fails, counts);
  judge("CodeModeTrend.tsx", size, await measure(trend), fails, counts);
  judge("CodeModeCompare.tsx", size, await measure(page.locator('[data-code-mode-by-kind] [role="radiogroup"], [data-code-mode-by-model] [role="radiogroup"]')), fails, counts);

  await head.first().getByRole("radio", { name: "Cost per outcome", exact: true }).click();
  const rate = page.locator('[data-outcomes-rate-row] [role="radiogroup"]');
  await until(() => anyVisible(rate), DRAW_LIMIT_MS);
  await sleep(500);
  judge("OutcomesSection.tsx", size, await measure(rate), fails, counts);

  const auto = page.locator("[data-autopilot-strip]").first();
  if (!(await pickPlace(page, "autopilot", () => shown(auto)))) return "at " + size.name + " the rail's Autopilot place drew no strip — the way in moved, not a finding";
  await auto.getByRole("tab", { name: "R&D", exact: true }).click();
  const views = page.locator('[role="radiogroup"]').filter({ has: page.getByRole("radio", { name: /^Waiting/ }) });
  await until(() => anyVisible(views), DRAW_LIMIT_MS);
  await sleep(500);
  judge("RndPanel.tsx", size, await measure(views), fails, counts);

  await auto.getByRole("tab", { name: "Bugs", exact: true }).click();
  const dash = page.getByRole("tab", { name: "Dashboard", exact: true }).first();
  if (!(await until(() => shown(dash), DRAW_LIMIT_MS))) return "at " + size.name + " Autopilot > Bugs drew no Dashboard tab — the way in moved, not a finding";
  await dash.click();
  const windows = page.locator('[role="radiogroup"]').filter({ has: page.getByRole("radio", { name: /^\d+\s*(d|days?)$/i }) });
  await until(() => anyVisible(windows), DRAW_LIMIT_MS);
  await sleep(500);
  judge("BugDashboard.tsx", size, await measure(windows, true), fails, counts);

  const pageWide = await page.evaluate(() => document.documentElement.scrollWidth);
  if (pageWide > size.width + 1) fails.push("the page is " + pageWide + " px wide on a " + size.width + " px screen");
  return null;
}

runCase(async (t) => {
  const fails = [];
  const counts = { trays: 0, minPhone: Infinity };
  for (const size of SIZES) {
    const lost = await walkSize(t, size, fails, counts);
    if (lost) return cannotRun(lost);
  }
  if (fails.length) return broken("SegmentedControl.tsx + data.css let a tray cut its labels: " + fails.join("; "));
  return held(counts.trays + " trays over 7 places at 390x844 and 1440x900 hold every label whole, on screen or in a tray that scrolls; the smallest phone option is " + counts.minPhone + " px");
});
