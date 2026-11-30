// The live dev client on :5183 draws her rail door only under an application -> openConsole() runs with its defaults and each companion probe and kit (companion-lands, companion-focus-deleted, companion-action-card-live, kaylee-clear-words, kaylee-fab-motion, station-doors, ws-context-identity-replay, talk-live, voice-kit, ears-page-kit) looks for her by its own selectors (door, disc or core) -> each of those selectors shows an element with a non-zero box within 20 s, and pressing it puts [data-companion-panel] on screen within 8 s.
//
// protects: .verify/lib/console.mjs, .verify/companion-lands.mjs, .verify/companion-focus-deleted.mjs, .verify/companion-action-card-live.mjs, .verify/kaylee-clear-words.mjs, .verify/kaylee-fab-motion.mjs, .verify/station-doors.mjs, .verify/ws-context-identity-replay.mjs, .verify/lib/talk-live.mjs, .verify/lib/voice-kit.mjs, .verify/lib/ears-page-kit.mjs, src/modules/companion/CompanionDock.tsx
// writes: none
import { readFileSync } from "node:fs";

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

const PLACES = [
  "companion-lands.mjs", "companion-focus-deleted.mjs", "companion-action-card-live.mjs", "kaylee-clear-words.mjs",
  "kaylee-fab-motion.mjs", "station-doors.mjs", "ws-context-identity-replay.mjs",
  "lib/talk-live.mjs", "lib/voice-kit.mjs", "lib/ears-page-kit.mjs",
];
// A place that names none of her marks of its own reaches her through the kit: any of them on screen will do.
const ANY_OF_HER = "[data-companion-door], [data-companion-fab] > .vv-fab, [data-companion-core]";
const PANEL = "[data-companion-panel]";
const SHOW_MS = 20000;
const PANEL_MS = 8000;

/** Every quoted selector of a place naming one of her marks, comment lines left out; ANY_OF_HER when it names none. */
function selectorsOf(place) {
  const code = readFileSync(VERIFY + "/" + place, "utf8").split("\n")
    .filter(function (line) { const s = line.trim(); return !(s.startsWith("//") || s.startsWith("*") || s.startsWith("/*")); })
    .join("\n");
  const found = new Set();
  for (const m of code.matchAll(/'([^'\n]*data-(?:companion-door|companion-fab|companion-core|home-core)[^'\n]*)'|"([^"\n]*data-(?:companion-door|companion-fab|companion-core|home-core)[^"\n]*)"/g)) found.add(m[1] ?? m[2]);
  return found.size ? [...found] : [ANY_OF_HER];
}

runCase(async (t) => {
  if (!(await uiAnswers())) return cannotRun("the dev client on :5183 did not answer — never a finding");
  const named = PLACES.map(function (place) { return { place: place, selectors: selectorsOf(place) }; });
  const { openConsole } = await import(KIT);
  const opened = await openWithin(openConsole);
  const every = ".verify/" + PLACES.join(", .verify/");
  if (!opened.ok) return broken("none can reach her — .verify/lib/console.mjs's openConsole() " + opened.said + ", so these never start: " + every);
  const { browser, page } = opened.value;
  t.defer(() => browser.close());
  const chat = page.url();
  const at = new URL(chat).pathname;
  await page.locator(ANY_OF_HER).filter({ visible: true }).first().waitFor({ state: "visible", timeout: SHOW_MS }).catch(function () {});
  const verdictOf = new Map(); // selector -> "" when it shows and opens her panel, else why not
  for (const { selectors } of named) {
    for (const sel of selectors) {
      if (verdictOf.has(sel)) continue;
      const n = await shownCount(page, sel);
      if (n === null) { verdictOf.set(sel, ""); continue; } // a quoted phrase that is not a selector
      if (n === 0) { verdictOf.set(sel, "nothing on screen"); continue; }
      const pressed = await within(page.locator(sel).filter({ visible: true }).first().click().then(function () {
        return page.locator(PANEL).filter({ visible: true }).first().waitFor({ state: "visible", timeout: PANEL_MS });
      }), PANEL_MS + 4000);
      verdictOf.set(sel, pressed.ok ? "" : "pressed, her panel did not show");
      await page.goto(chat, { waitUntil: "domcontentloaded" }).catch(function () {});
      await page.locator(ANY_OF_HER).filter({ visible: true }).first().waitFor({ state: "visible", timeout: SHOW_MS }).catch(function () {});
    }
  }
  const failing = [];
  for (const { place, selectors } of named) {
    const bad = selectors.find(function (sel) { return verdictOf.get(sel); });
    if (bad) failing.push(".verify/" + place + " (" + bad + ": " + verdictOf.get(bad) + ")");
  }
  if (failing.length) return broken("on " + at + ", where openConsole() left the page, " + failing.length + " of " + PLACES.length + " cannot reach her: " + failing.join(", "));
  return held("on " + at + ", where openConsole() left the page, every one of the " + PLACES.length + " places' selectors shows her and opens her panel");
});
