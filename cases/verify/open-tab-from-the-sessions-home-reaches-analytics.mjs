// openConsole({project: false}) with the theme pinned has signed in and stands on /home, the sessions home, at 1440x900 -> openTab(page, 'Analytics') is called, as the card's probe did -> it answers true within 45 s: the kit reaches a place from the home (its Menu, then the place), and never times out or answers BLOCKED because the home draws no views rail and no palette.
//
// protects: .verify/lib/console.mjs
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const LIB = "/home/lyphe/.claude/claudecodeui_lyphe/.verify/lib";
const UI = "http://127.0.0.1:5183";
async function within(p, ms) {
  let timer;
  const r = await Promise.race([
    p.then((v) => ({ ok: true, value: v }), (e) => ({ ok: false, said: "threw " + String(e && e.message).split("\n")[0].slice(0, 200) })),
    new Promise((res) => { timer = setTimeout(() => res({ ok: false, said: "did not finish in " + ms / 1000 + " s" }), ms); }),
  ]);
  clearTimeout(timer);
  return r;
}
async function up() { try { await fetch(UI, { signal: AbortSignal.timeout(10000) }); return true; } catch { return false; } }

runCase(async (t) => {
  if (!(await up())) return cannotRun("the dev client on :5183 did not answer — never a finding");
  const kit = await import(LIB + "/console.mjs");
  const { HARNESS_PREFERENCES } = await import(LIB + "/prefs-pin.mjs");
  const opened = await within(kit.openConsole({ project: false, preferences: { ...HARNESS_PREFERENCES, theme: "light", themeFollowsSun: false } }), 90000);
  if (!opened.ok) { setTimeout(() => process.exit(2), 5000).unref(); return cannotRun("openConsole({project:false}) " + opened.said + " — another case judges the landing"); }
  const { browser, page, appUrl } = opened.value;
  t.defer(() => browser.close());
  await page.goto(appUrl.replace(/\/$/, "") + "/home", { waitUntil: "domcontentloaded" });
  await page.locator(kit.HOME_CHAT_PRESS).filter({ visible: true }).first().waitFor({ timeout: 60000 }).catch(() => {});
  const tab = await within(kit.openTab(page, "Analytics"), 45000);
  const at = await page.evaluate(() => location.pathname + location.search);
  if (!tab.ok) return broken(".verify/lib/console.mjs: openTab(page, 'Analytics') on /home " + tab.said + " (page at " + at + ")");
  if (tab.value !== true) return broken(".verify/lib/console.mjs: openTab(page, 'Analytics') on /home answered " + JSON.stringify(tab.value) + " (page at " + at + ")");
  return held("openTab(page, 'Analytics') from /home answered true (page at " + at + ")");
});
