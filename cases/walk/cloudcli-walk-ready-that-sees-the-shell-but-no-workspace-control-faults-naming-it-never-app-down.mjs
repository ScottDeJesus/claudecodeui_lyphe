// protects: walk/app.mjs, /home/lyphe/.claude/hooks/web_walk/node/errors.mjs, /home/lyphe/.claude/hooks/web_walk/settled.py
// writes: none
//
// CloudCLI's walk adapter tells an outage from a workspace control it no longer finds (card: the app sometimes fails to load
// the workspace for a while, then the check gives up). ready() is driven in a real browser on two pages the case serves
// itself, never the app: one draws the shell (the sidebar region attached, hidden) and no workspace control, the other
// draws nothing. The first must fail naming the control it sought, with a fault that is not app-down and that faultOf
// turns into a kind settled.py counts as the helper's; the second must still fail as app-down. Both waits run side by
// side, so the case takes one ready limit (45 s), not two.

import fs from "node:fs";
import { pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ADAPTER = "/home/lyphe/.claude/claudecodeui_lyphe/walk/app.mjs";
const ERRORS = "/home/lyphe/.claude/hooks/web_walk/node/errors.mjs";
const SETTLED = "/home/lyphe/.claude/hooks/web_walk/settled.py";
const PLAYWRIGHT = "/home/lyphe/.claude/hooks/web_walk/node/node_modules/playwright/index.mjs";
const BASE = "http://walk-case.test";
const SERVED = /^http:\/\/walk-case\.test\//;
const SHELL_ONLY = '<!doctype html><html><body><div data-sidebar-region="aside" class="hidden" hidden><aside>sidebar</aside></div><main><p>workspace body</p></main></body></html>';
const NOTHING = "<!doctype html><html><body></body></html>";
/** The controls ready() seeks for the workspace: the rail head, the Places Menu button, the phone's Open menu. */
const NAMES_A_CONTROL = /\bmenu\b|places-rail-head|rail head|\brail\b/i;

const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 200);

/** The quoted kinds of settled.py's NOT_HELPER_FAULTS tuple; null when it names none. */
function notHelperFaults() {
  const tuple = fs.readFileSync(SETTLED, "utf8").match(/^NOT_HELPER_FAULTS\s*=\s*\(([^)]*)\)/m);
  return tuple ? [...tuple[1].matchAll(/"([^"]+)"|'([^']+)'/g)].map((m) => m[1] ?? m[2]) : null;
}

async function readyOn(browser, ready, html) {
  const context = await browser.newContext();
  try {
    await context.route(SERVED, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
    const page = await context.newPage();
    await page.goto(BASE + "/?walk");
    try {
      await ready(page, { base: BASE, api: BASE });
      return { resolved: true };
    } catch (error) {
      return { resolved: false, error };
    }
  } finally {
    await context.close().catch(() => null);
  }
}

runCase(async () => {
  for (const file of [ADAPTER, ERRORS, SETTLED, PLAYWRIGHT]) if (!fs.existsSync(file)) return cannotRun(file + " is missing");
  const notHelper = notHelperFaults();
  if (!notHelper) return broken("hooks/web_walk/settled.py: no NOT_HELPER_FAULTS tuple to read");
  const { ready } = await import(pathToFileURL(ADAPTER).href);
  const { faultOf } = await import(pathToFileURL(ERRORS).href);
  const { chromium } = await import(pathToFileURL(PLAYWRIGHT).href);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (error) {
    return cannotRun("chromium would not launch: " + firstLine(error));
  }
  try {
    const [shell, blank] = await Promise.all([readyOn(browser, ready, SHELL_ONLY), readyOn(browser, ready, NOTHING)]);
    const adapterWrong = [];
    const errorsWrong = [];
    if (shell.resolved) adapterWrong.push("ready resolved on a shell with no workspace control");
    else {
      const e = shell.error;
      if (e?.fault === "app-down") adapterWrong.push('a shell drawn with no workspace control was faulted app-down ("' + firstLine(e) + '")');
      if (!NAMES_A_CONTROL.test(String(e?.message))) adapterWrong.push('the miss names no control it sought ("' + firstLine(e) + '")');
      const kind = faultOf(e);
      if (notHelper.includes(kind)) errorsWrong.push('faultOf made the miss "' + kind + '", which NOT_HELPER_FAULTS (' + notHelper.join(", ") + ") counts as never the helper's");
    }
    if (blank.resolved) adapterWrong.push("ready resolved on a page that drew nothing");
    else if (blank.error?.fault !== "app-down" || faultOf(blank.error) !== "app-down") {
      adapterWrong.push("a page that drew nothing was faulted " + blank.error?.fault + " (faultOf " + faultOf(blank.error) + '), not app-down ("' + firstLine(blank.error) + '")');
    }
    const wrong = [];
    if (adapterWrong.length) wrong.push("walk/app.mjs: " + adapterWrong.join("; "));
    if (errorsWrong.length) wrong.push("hooks/web_walk/node/errors.mjs: " + errorsWrong.join("; "));
    if (wrong.length) return broken(wrong.join(" | "));
    return held("shell without a workspace control -> fault " + (shell.error.fault ?? "(none)") + ", faultOf " + faultOf(shell.error) + ': "' + firstLine(shell.error) + '"; a page drawing nothing -> app-down');
  } finally {
    await browser.close().catch(() => null);
  }
});
