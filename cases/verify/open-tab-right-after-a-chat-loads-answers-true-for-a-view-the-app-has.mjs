// openConsole() has landed on a /session/<id> chat at 1440x900 with no application up -> the chat is loaded again (page.goto, domcontentloaded) and openTab(page, 'Files') is called at once, as a probe does after its own navigation -> openTab answers true within 25 s; it never answers false (no such view) for a view the app draws just because the hidden views rail had not drawn its buttons yet.
//
// protects: .verify/lib/console.mjs, .verify/lib/layout-nav.mjs
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const KIT = "/home/lyphe/.claude/claudecodeui_lyphe/.verify/lib/console.mjs";
const UI = "http://127.0.0.1:5183";
const LIMIT_MS = 70000;
const STEP_MS = 25000;

async function within(p, ms) {
  let timer;
  const r = await Promise.race([
    p.then(function (v) { return { ok: true, value: v }; }, function (e) { return { ok: false, said: "threw " + String(e && e.message).split("\n")[0].slice(0, 160) }; }),
    new Promise(function (resolve) { timer = setTimeout(function () { resolve({ ok: false, said: "did not finish in " + ms / 1000 + " s" }); }, ms); }),
  ]);
  clearTimeout(timer);
  return r;
}

runCase(async (t) => {
  try { await fetch(UI, { signal: AbortSignal.timeout(10000) }); } catch (error) { return cannotRun("the dev client on :5183 did not answer — never a finding"); }
  const m = await import(KIT);
  const opened = await within(m.openConsole({}), LIMIT_MS);
  if (!opened.ok) {
    setTimeout(function () { process.exit(2); }, 5000).unref();
    return cannotRun("openConsole() " + opened.said + " — another case judges the landing");
  }
  const { browser, page } = opened.value;
  t.defer(() => browser.close());
  const chat = page.url();
  await page.goto(chat, { waitUntil: "domcontentloaded" });
  const tab = await within(m.openTab(page, "Files"), STEP_MS);
  if (!tab.ok) return broken(".verify/lib/console.mjs: openTab('Files') called as the chat loaded " + tab.said);
  if (tab.value !== true) return broken(".verify/lib/console.mjs: openTab('Files') called as the chat loaded answered " + JSON.stringify(tab.value) + " — the view exists (the palette's Go to Files row), but the hidden views rail had not drawn its button yet");
  return held("openTab('Files') called as the chat loaded answered true");
});
