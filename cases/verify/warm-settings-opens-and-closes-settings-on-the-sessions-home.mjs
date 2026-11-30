// openConsole(SCRATCH_PAGE) against the dev client has signed in, the page is on /home and scratch-page's untilBooted has resolved -> warmSettings(page) is called, as the kaylee showings do -> it resolves within 50 s with Settings opened and closed again (no .modal-backdrop left), never timing out on a views-rail Settings button the home keeps hidden.
//
// protects: .verify/lib/scratch-page.mjs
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
  const scratch = await import(LIB + "/scratch-page.mjs");
  const opened = await within(kit.openConsole({ ...scratch.SCRATCH_PAGE }), 120000);
  if (!opened.ok) { setTimeout(() => process.exit(2), 5000).unref(); return cannotRun("openConsole(SCRATCH_PAGE) " + opened.said + " — another case judges the landing"); }
  const { browser, page, appUrl } = opened.value;
  t.defer(() => browser.close());
  await page.goto(appUrl.replace(/\/$/, "") + "/home", { waitUntil: "domcontentloaded" });
  const booted = await within(scratch.untilBooted(page, 30000), 35000);
  if (!booted.ok) return cannotRun("untilBooted on /home " + booted.said + " — another case judges it");
  const warm = await within(scratch.warmSettings(page), 50000);
  if (!warm.ok) return broken(".verify/lib/scratch-page.mjs: warmSettings on /home " + warm.said);
  const left = await page.locator(".modal-backdrop").count();
  if (left) return broken(".verify/lib/scratch-page.mjs: warmSettings on /home resolved but left " + left + " .modal-backdrop open");
  return held("warmSettings on /home opened and closed Settings");
});
