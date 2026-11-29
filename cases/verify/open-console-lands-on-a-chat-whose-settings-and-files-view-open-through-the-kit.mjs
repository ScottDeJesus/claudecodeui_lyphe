// The live dev client on :5183 boots to /home, where the sidebar and views rail are held display:none (ProjectSidebarRegion's aside, on every page with no application up) -> a probe calls the verify kit's openConsole() with its defaults at 1440x900, then openSettings() and closeSettings(), then openTab('Files') -> openConsole returns within 70 s on a /session/<id> chat, Settings opens and closes within 25 s, and openTab answers true within 25 s without a timeout.
//
// protects: .verify/lib/console.mjs, .verify/lib/layout-nav.mjs, .verify/lib/app-load.mjs, .verify/lib/prefs-pin.mjs
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const VERIFY = "/home/lyphe/.claude/claudecodeui_lyphe/.verify";
const KIT = VERIFY + "/lib/console.mjs";
const UI = "http://127.0.0.1:5183";
const LIMIT_MS = 70000;

/** Elements of selector sel on screen with a non-zero box; null when sel is no selector. */
async function shownCount(page, sel) {
  try {
    return await page.locator(sel).evaluateAll(function (els) {
      return els.filter(function (e) {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
      }).length;
    });
  } catch (error) {
    return null;
  }
}

/** p raced against ms: "ok" with its value, "threw <first line>", or "did not finish in N s". */
async function within(p, ms) {
  let timer;
  const r = await Promise.race([
    p.then(function (v) { return { ok: true, value: v }; }, function (e) { return { ok: false, said: "threw " + String(e && e.message).split("\n")[0].slice(0, 160) }; }),
    new Promise(function (resolve) { timer = setTimeout(function () { resolve({ ok: false, said: "did not finish in " + ms / 1000 + " s" }); }, ms); }),
  ]);
  clearTimeout(timer);
  return r;
}

/** openConsole() with its defaults, raced against LIMIT_MS. A late or failed one ends the process shortly after the verdict
 *  line, because its browser is still open and openConsole closes nothing on a throw. */
async function openWithin(openConsole) {
  const r = await within(openConsole({}), LIMIT_MS);
  if (!r.ok) setTimeout(function () { process.exit(1); }, 5000).unref();
  return r;
}

async function uiAnswers() {
  try {
    const r = await fetch(UI, { signal: AbortSignal.timeout(10000) });
    return r.status < 500;
  } catch (error) {
    return false;
  }
}

const STEP_MS = 25000;

runCase(async (t) => {
  if (!(await uiAnswers())) return cannotRun("the dev client on :5183 did not answer — never a finding");
  const m = await import(KIT);
  const started = Date.now();
  const opened = await openWithin(m.openConsole);
  if (!opened.ok) return broken(".verify/lib/console.mjs: openConsole() with its defaults " + opened.said);
  const { browser, page } = opened.value;
  t.defer(() => browser.close());
  const seconds = Math.round((Date.now() - started) / 1000);
  const at = new URL(page.url()).pathname;
  const chat = page.url();
  const fails = [];
  if (!/^\/session\/[^/]+/.test(at)) fails.push("it landed on " + at + ", not a chat");
  const settings = await within(m.openSettings(page).then(function () { return m.closeSettings(page); }), STEP_MS);
  if (!settings.ok) fails.push("openSettings()/closeSettings() " + settings.said);
  await page.goto(chat, { waitUntil: "domcontentloaded" }).catch(function () {});
  await page.waitForTimeout(3000);
  const tab = await within(m.openTab(page, "Files"), STEP_MS);
  if (!tab.ok) fails.push("openTab('Files') " + tab.said);
  else if (tab.value !== true) fails.push("openTab('Files') answered " + JSON.stringify(tab.value));
  if (fails.length) return broken(".verify/lib/console.mjs: openConsole() returned in " + seconds + " s on " + at + " but " + fails.join("; and "));
  return held("openConsole() returned in " + seconds + " s on " + at + "; Settings opened and closed and openTab('Files') answered true");
});
