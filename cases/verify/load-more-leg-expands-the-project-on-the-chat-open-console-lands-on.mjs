// openConsole() with its default project step has landed on a /session/<id> chat at 1440x900 -> runLoadMoreLeg(page, 1) is called on that chat -> it answers within 70 s with one recorded click on the claudecodeui_lyphe project's older-conversations button: it brings an application up so the sidebar's project view is drawn, and never times out waiting for a sidebar the page does not draw.
//
// protects: .verify/lib/load-more-leg.mjs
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
  const leg = await import(LIB + "/load-more-leg.mjs");
  const opened = await within(kit.openConsole({}), 90000);
  if (!opened.ok) { setTimeout(() => process.exit(2), 5000).unref(); return cannotRun("openConsole() " + opened.said + " — another case judges the landing"); }
  const { browser, page } = opened.value;
  t.defer(() => browser.close());
  const chat = page.url();
  const parts = [];
  const seen = [];
  for (const [label, vp] of [["1440 px", { width: 1440, height: 900 }]]) {
    await page.setViewportSize(vp);
    await page.goto(chat, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    const r = await within(leg.runLoadMoreLeg(page, 1), 70000);
    if (!r.ok) parts.push("at " + label + " runLoadMoreLeg " + r.said);
    else if (!r.value?.clicks?.length) parts.push("at " + label + " runLoadMoreLeg recorded no click");
    else seen.push(label + ": " + r.value.startRows + " -> " + r.value.endRows + " rows");
  }
  if (parts.length) return broken(".verify/lib/load-more-leg.mjs on " + new URL(chat).pathname + ": " + parts.join("; "));
  return held("runLoadMoreLeg clicked once at 1440 px (" + seen.join(", ") + ")");
});
