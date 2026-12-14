// protects: .verify/lib/console.mjs, .verify/panel-fill.mjs, src/modules/chat/transcript/ChatMessageImages.tsx
// writes: none
//
// The live dev client on :5183 with every chat-picture request answered 404 by this case (a picture whose file is gone, as
// ChatMessageImages.tsx fetches it: api.assets.image, then api.readFileBlob's /files/content) -> openConsole() with its
// defaults, and openConsole() as .verify/panel-fill.mjs calls it, each page reloaded (panel-fill's reloadForStubs) and left
// 5 s -> no error tagged `authenticated` is a "Failed to load resource ... 404": a walk's console gate counts its own screens.

import { readFileSync } from "node:fs";
import pw from "/opt/shadow-connector/node_modules/playwright/index.js";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const VERIFY = "/home/lyphe/.claude/claudecodeui_lyphe/.verify";
const KIT = VERIFY + "/lib/console.mjs";
const UI = "http://127.0.0.1:5183";
const LIMIT_MS = 100000;
const SETTLE_MS = 5000;
const GONE = /Failed to load resource.*\b404\b/;
const PICTURE_PATH = /\.(png|jpe?g|gif|webp|svg|bmp)$/i;

/** Every chat-picture URL this case answered 404, in order. */
const served = [];

function isPicture(url) {
  try {
    const u = new URL(String(url));
    if (u.pathname.startsWith("/api/assets/")) return true;
    return u.pathname.endsWith("/files/content") && PICTURE_PATH.test(u.searchParams.get("path") || "");
  } catch (error) {
    return false;
  }
}

// console.mjs launches through this same playwright module's chromium: every context it makes answers a picture with 404.
const chromium = pw.chromium;
const launch = chromium.launch.bind(chromium);
chromium.launch = async function (options) {
  const browser = await launch(options);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async function (contextOptions) {
    const context = await newContext(contextOptions);
    await context.route(function (url) { return isPicture(url.href); }, function (route) {
      served.push(route.request().url());
      return route.fulfill({ status: 404, contentType: "text/plain", body: "gone" });
    });
    return context;
  };
  return browser;
};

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

async function uiAnswers() {
  try {
    const r = await fetch(UI, { signal: AbortSignal.timeout(10000) });
    return r.status < 500;
  } catch (error) {
    return false;
  }
}

/** The options panel-fill.mjs hands openConsole, read off its source: its APP, light, 1440x900, and project:false if it says so. */
function panelFillOptions() {
  const src = readFileSync(VERIFY + "/panel-fill.mjs", "utf8");
  const options = { dark: false, viewport: { width: 1440, height: 900 } };
  const app = /const APP = (['"`])([^'"`$]+)\1/.exec(src);
  if (app && /^https?:\/\//.test(app[2])) options.appUrl = app[2];
  if (/openConsole\(\{[^)]*project:\s*false/.test(src)) options.project = false;
  return options;
}

async function walk(openConsole, label, options, t) {
  const before = served.length;
  const r = await within(openConsole(options), LIMIT_MS);
  if (!r.ok) {
    setTimeout(function () { process.exit(1); }, 5000).unref();
    return { label, fail: "openConsole(" + JSON.stringify(options) + ") " + r.said };
  }
  const { browser, page, errors } = r.value;
  t.defer(function () { return browser.close().catch(function () {}); });
  await page.reload({ waitUntil: "networkidle" }).catch(function () {});
  await page.waitForTimeout(SETTLE_MS);
  const at = new URL(page.url()).pathname;
  const gone = errors.filter(function (line) { return line.startsWith("authenticated") && GONE.test(line); });
  const pictures = served.length - before;
  await browser.close().catch(function () {});
  return { label, at, gone: gone.length, pictures };
}

runCase(async (t) => {
  if (!(await uiAnswers())) return cannotRun("the dev client on :5183 did not answer — never a finding");
  const m = await import(KIT);
  const results = [];
  results.push(await walk(m.openConsole, "defaults", {}, t));
  results.push(await walk(m.openConsole, "as panel-fill", panelFillOptions(), t));
  const fails = [];
  for (const r of results) {
    const places = r.label === "defaults" ? ".verify/lib/console.mjs" : ".verify/lib/console.mjs and .verify/panel-fill.mjs";
    if (r.fail) fails.push(places + ": " + r.label + " " + r.fail);
    else if (r.gone > 0) {
      fails.push(places + ": " + r.label + " landed on " + r.at + " and after a reload its authenticated errors held " + r.gone +
        " 'Failed to load resource 404' line(s) from " + r.pictures + " picture request(s) of src/modules/chat/transcript/ChatMessageImages.tsx answered 404");
    }
  }
  if (fails.length) return broken(fails.join("; and "));
  return held(results.map(function (r) { return r.label + " on " + r.at + ": 0 authenticated 404s (" + r.pictures + " picture requests answered 404)"; }).join("; "));
});
