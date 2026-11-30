// The verify kit's native-scroll-surfaces.mjs, load-more-leg.mjs and scratch-page.mjs as they stand, with the dev client on :5183 starting on /home -> each file is read and scratch-page's untilBooted runs on /home -> native-scroll-surfaces names no md:w-[17.5rem] sidebar project-row button and no views-rail Roadmap button, load-more-leg presses no "Open menu" button (/home draws neither visibly at 390 or 1440 px), and untilBooted resolves on /home within 30 s.
//
// protects: .verify/lib/native-scroll-surfaces.mjs, .verify/lib/load-more-leg.mjs, .verify/lib/scratch-page.mjs
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import fs from "node:fs";

const LIB = "/home/lyphe/.claude/claudecodeui_lyphe/.verify/lib";
const UI = "http://127.0.0.1:5183";
const LIMIT_MS = 120000;
const BOOT_MS = 30000;
// Measured on /home at 390 and 1440 px, 2026-11-29: the project row 0 in the page, the rail's Roadmap button and the
// "Open menu" button 0 visible. A file that still waits on or presses one of them times out there.
const STALE = [
  { file: "native-scroll-surfaces.mjs", why: "names the md:w-[17.5rem] sidebar project-row button", re: /md\\{0,2}:w-\\{0,2}\[17\\{0,2}\.5rem/ },
  { file: "native-scroll-surfaces.mjs", why: "presses the views rail's Roadmap button", re: /button\[aria-label=\\?["']Roadmap\\?["']\]/ },
  { file: "load-more-leg.mjs", why: "presses the \"Open menu\" button", re: /aria-label=\\?["']Open menu\\?["']/ },
];
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

async function within(p, ms) {
  let timer;
  const r = await Promise.race([
    p.then((v) => ({ ok: true, value: v }), (e) => ({ ok: false, said: "threw " + String(e && e.message).split("\n")[0].slice(0, 160) })),
    new Promise((res) => { timer = setTimeout(() => res({ ok: false, said: "did not finish in " + ms / 1000 + " s" }), ms); }),
  ]);
  clearTimeout(timer);
  return r;
}

runCase(async (t) => {
  const parts = [];
  for (const s of STALE) {
    const text = code(fs.readFileSync(LIB + "/" + s.file, "utf8"));
    if (s.re.test(text)) parts.push(".verify/lib/" + s.file + " " + s.why + ", which /home no longer draws visibly");
  }
  let live = "";
  let up = true;
  try { await fetch(UI, { signal: AbortSignal.timeout(10000) }); } catch { up = false; }
  if (up) {
    const kit = await import(LIB + "/console.mjs");
    const scratch = await import(LIB + "/scratch-page.mjs");
    const opened = await within(kit.openConsole({ ...scratch.SCRATCH_PAGE }), LIMIT_MS);
    if (!opened.ok) {
      setTimeout(() => process.exit(parts.length ? 1 : 2), 5000).unref();
      if (parts.length) return broken(parts.join("; ") + " (openConsole " + opened.said + ", so scratch-page's untilBooted was not judged)");
      return cannotRun("openConsole(SCRATCH_PAGE) " + opened.said + " — another case judges the landing");
    }
    const { browser, page, appUrl } = opened.value;
    t.defer(() => browser.close());
    await page.goto(appUrl.replace(/\/$/, "") + "/home", { waitUntil: "domcontentloaded" });
    const booted = await within(scratch.untilBooted(page, BOOT_MS), BOOT_MS + 5000);
    if (!booted.ok) parts.push(".verify/lib/scratch-page.mjs: untilBooted on " + new URL(page.url()).pathname + " " + booted.said);
    else live = ", and scratch-page's untilBooted resolved on /home";
  } else if (!parts.length) {
    return cannotRun("the dev client on :5183 did not answer — never a finding");
  }
  if (parts.length) return broken(parts.join("; ") + (up ? "" : " (the dev client on :5183 did not answer, so scratch-page's untilBooted was not judged)"));
  return held("native-scroll-surfaces names no project row or rail Roadmap button, load-more-leg presses no Open menu" + live);
});
