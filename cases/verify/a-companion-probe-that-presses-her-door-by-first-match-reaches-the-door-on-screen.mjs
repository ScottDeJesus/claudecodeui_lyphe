// openConsole() has left the page on a chat with no application up, where the hidden views rail still holds a [data-companion-door] before the places rail's -> each companion probe and kit that takes a quoted door selector with .first() and no :visible (as ws-context-identity-replay.mjs line 101 presses '[data-companion-door]'.first()) is read -> for every such selector, the first element in DOM order has a non-zero box, so the press lands on her door on screen and not on the hidden one.
//
// protects: .verify/lib/console.mjs, .verify/companion-lands.mjs, .verify/companion-focus-deleted.mjs, .verify/companion-action-card-live.mjs, .verify/kaylee-clear-words.mjs, .verify/kaylee-fab-motion.mjs, .verify/station-doors.mjs, .verify/ws-context-identity-replay.mjs, .verify/lib/talk-live.mjs, .verify/lib/voice-kit.mjs, .verify/lib/ears-page-kit.mjs, src/modules/project-workspace/places/PlacesRail.tsx, src/modules/project-workspace/WorkspaceRail.tsx, src/modules/companion/CompanionDock.tsx
// writes: none
import { readFileSync } from "node:fs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const VERIFY = "/home/lyphe/.claude/claudecodeui_lyphe/.verify";
const KIT = VERIFY + "/lib/console.mjs";
const UI = "http://127.0.0.1:5183";
const LIMIT_MS = 70000;
const PLACES = [
  "companion-lands.mjs", "companion-focus-deleted.mjs", "companion-action-card-live.mjs", "kaylee-clear-words.mjs",
  "kaylee-fab-motion.mjs", "station-doors.mjs", "ws-context-identity-replay.mjs",
  "lib/talk-live.mjs", "lib/voice-kit.mjs", "lib/ears-page-kit.mjs",
];

/** The blind presses of a place: each line (comments left out) taking a quoted door selector with .first(), where neither the
 *  selector nor the line says :visible, and the line is not an attached-only wait or a read of an attribute or a count. */
function blindOf(place) {
  const found = [];
  readFileSync(VERIFY + "/" + place, "utf8").split("\n").forEach(function (line, i) {
    const s = line.trim();
    if (s.startsWith("//") || s.startsWith("*") || s.startsWith("/*")) return;
    if (!line.includes(".first()") || line.includes(":visible") || /attached|getAttribute|\.count\(\)/.test(line)) return;
    for (const m of line.matchAll(/'([^'\n]*data-companion-door[^'\n]*)'|"([^"\n]*data-companion-door[^"\n]*)"/g)) found.push({ line: i + 1, sel: m[1] ?? m[2] });
  });
  return found;
}

async function firstBox(page, sel) {
  try {
    return await page.locator(sel).first().evaluate(function (e) { const r = e.getBoundingClientRect(); return Math.round(r.width) + "x" + Math.round(r.height); }, null, { timeout: 5000 });
  } catch (error) {
    return "none";
  }
}

runCase(async (t) => {
  try { await fetch(UI, { signal: AbortSignal.timeout(10000) }); } catch (error) { return cannotRun("the dev client on :5183 did not answer — never a finding"); }
  const blind = PLACES.flatMap(function (place) { return blindOf(place).map(function (b) { return Object.assign({ place: place }, b); }); });
  if (blind.length === 0) return held("no companion probe or kit takes a quoted door selector with .first() and no :visible");
  const { openConsole } = await import(KIT);
  let timer;
  const opened = await Promise.race([openConsole({}).then(function (s) { return { s: s }; }, function (e) { return { e: e }; }), new Promise(function (r) { timer = setTimeout(function () { r({ late: true }); }, LIMIT_MS); })]);
  clearTimeout(timer);
  if (!opened.s) {
    setTimeout(function () { process.exit(2); }, 5000).unref();
    return cannotRun("openConsole() did not land (" + (opened.late ? "late" : String(opened.e && opened.e.message).split("\n")[0].slice(0, 160)) + ") — another case judges that");
  }
  const { browser, page } = opened.s;
  t.defer(() => browser.close());
  await page.locator("[data-companion-door]:visible").first().waitFor({ timeout: 20000 }).catch(function () {});
  const at = new URL(page.url()).pathname;
  const failing = [];
  for (const b of blind) {
    const box = await firstBox(page, b.sel);
    if (box === "none" || box.startsWith("0x") || box.endsWith("x0")) failing.push(".verify/" + b.place + ":" + b.line + " ('" + b.sel + "'.first() is " + box + ")");
  }
  if (failing.length) return broken("on " + at + " a .first() press with no :visible lands on a door that is not on screen: " + failing.join(", "));
  return held("on " + at + " every quoted door selector taken with .first() and no :visible (" + blind.length + ") finds her door on screen first");
});
