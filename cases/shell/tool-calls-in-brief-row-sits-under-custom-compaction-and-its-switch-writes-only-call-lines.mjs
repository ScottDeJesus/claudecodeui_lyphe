// protects: src/modules/settings/tabs/agents-settings/sections/content/RunnerCallLinesRow.tsx, src/modules/settings/tabs/agents-settings/sections/content/RunnerModelContent.tsx, src/shared/hooks/useCustomCompactionSwitch.ts, src/shared/api.ts, src/modules/i18n/locales/en/settings.json
// writes: none
//
// compaction-call-lines, phase 5 (seam E): Tool calls in brief, the second compaction flag, is a row of Settings -> Agents
// drawn directly under Custom compaction and in its grammar. With Custom compaction off the row still moves, says in the
// plain tone that it takes effect once Custom compaction is on, and names the effort its lines are written at. Its press is
// optimistic, is never disabled while the write is out, and writes the call-lines route alone, never the compaction flag.
//
// Every /api/settings/custom-compaction request is answered here (a context route, so the service worker's fetch is seen
// too): nothing reaches the server and the operator's flag files are never written. The answer to the PUT is held 1.5 s
// so the switch can be read while the write is in flight.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { until } from "../lib/agents_settings.mjs";

const SWITCH_ROUTE = /\/api\/settings\/custom-compaction(\/call-lines)?\/?(\?|$)/;
const WINDOW = ".modal-backdrop";
const ROW = WINDOW + " [data-runner-call-lines]";
const COMPACTION_ROW = WINDOW + " [data-runner-compaction]";
const ANSWER_HELD_MS = 1500;
const FIRST = { enabled: false, callLines: false, linesEffort: "low", model: "claude-haiku-4-5", effort: "medium", ready: true, why: "" };

const json = (status, body) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function bodyOf(request) {
  try { return request.postDataJSON(); } catch { return request.postData(); }
}

// The Settings window, opened as lib/agents_settings.mjs opens it, and waited on by the Custom compaction row: the lib's
// openAgents waits for the bug-board width row, which Settings -> Agents no longer draws.
const RAIL_SETTINGS = ':is(nav[aria-label="Views"] button[aria-label="Settings"], [data-places-rail-nav] button[data-place="settings"])';
const HOME_MENU = 'button[aria-label="Menu"]';
const SETTINGS_WINDOW = ".modal-backdrop";
const OPEN_WAIT_MS = 30000;

async function openRunnerRows(page) {
  await page.locator(RAIL_SETTINGS + ":visible, " + HOME_MENU + ":visible").first().waitFor({ timeout: OPEN_WAIT_MS });
  if ((await page.locator(RAIL_SETTINGS + ":visible").count()) > 0) {
    await page.locator(RAIL_SETTINGS + ":visible").first().click({ timeout: OPEN_WAIT_MS });
  } else {
    await page.locator(HOME_MENU + ":visible").first().click();
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click({ timeout: OPEN_WAIT_MS });
  }
  const tab = page.locator(SETTINGS_WINDOW).getByRole("button", { name: "Agents", exact: true }).first();
  await tab.waitFor({ timeout: 5000 }).catch(() => undefined);
  if ((await tab.count()) > 0) await tab.click({ timeout: 10000 }).catch(() => undefined);
  await page.locator(SETTINGS_WINDOW + " [data-runner-compaction]").first().waitFor({ timeout: OPEN_WAIT_MS });
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: { width: 1440, height: 900 } });
  let state = { ...FIRST };
  const writes = [];
  await page.context().route(SWITCH_ROUTE, async (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill(json(200, state));
    const path = new URL(request.url()).pathname;
    const body = bodyOf(request);
    writes.push({ method: request.method(), path, body });
    if (/\/call-lines\/?$/.test(path) && body && typeof body.enabled === "boolean") {
      await sleep(ANSWER_HELD_MS);
      state = { ...state, callLines: body.enabled };
    }
    return route.fulfill(json(200, state));
  });
  await openRunnerRows(page);
  const row = page.locator(ROW).first();
  const position = async () => ((await row.count()) > 0 ? await row.getAttribute("data-runner-call-lines") : null);
  if (!(await until(async () => (await position()) === "off", 10000))) {
    return broken("over an answer of callLines false, Settings -> Agents draws no Tool calls in brief row reading off (data-runner-call-lines: " + (await position()) + ")");
  }
  await row.scrollIntoViewIfNeeded();
  const wrong = [];
  const order = await page.locator(WINDOW).first().evaluate((root) => {
    const names = [];
    for (const el of root.querySelectorAll("*")) {
      const name = Array.from(el.attributes).map((a) => a.name).find((n) => n.startsWith("data-runner-"));
      if (name && names[names.length - 1] !== name) names.push(name);
    }
    return names;
  });
  const at = order.indexOf("data-runner-compaction");
  if (at < 0 || order[at + 1] !== "data-runner-call-lines") {
    wrong.push("the row is not the next runner row after Custom compaction (runner rows in order: " + order.join(", ") + ")");
  }
  const text = clean(await row.innerText());
  if (!text.includes("Tool calls in brief")) wrong.push("the row is not labelled Tool calls in brief: " + text.slice(0, 120));
  if (!/takes effect once Custom compaction is on/i.test(text)) wrong.push("with Custom compaction off it does not say it takes effect once Custom compaction is on: " + text.slice(0, 200));
  if (!/\blow effort\b/.test(text)) wrong.push("it does not name low, the lines' effort word: " + text.slice(0, 200));
  const toggle = row.getByRole("switch").first();
  if ((await toggle.count()) === 0) return broken("the row holds no switch: " + text.slice(0, 160));
  if (await toggle.isDisabled()) wrong.push("its switch is disabled while Custom compaction is off");
  await toggle.click({ timeout: 10000 });
  await sleep(400);
  const midChecked = await toggle.isChecked().catch(() => null);
  const midDisabled = await toggle.isDisabled().catch(() => null);
  if (midDisabled !== false) wrong.push("its switch is disabled while the write is in flight");
  if (midChecked !== true) wrong.push("while the write is in flight the switch does not show on (checked: " + midChecked + ")");
  if (!(await until(async () => (await position()) === "on", 8000))) wrong.push("after the answer callLines true the row reads " + (await position()) + ", not on");
  const lines = writes.filter((w) => /\/call-lines\/?$/.test(w.path));
  const other = writes.filter((w) => !/\/call-lines\/?$/.test(w.path));
  if (lines.length !== 1 || lines[0].method !== "PUT" || JSON.stringify(lines[0].body) !== JSON.stringify({ enabled: true })) {
    wrong.push("the press sent " + JSON.stringify(lines) + ", not one PUT {enabled:true} to /api/settings/custom-compaction/call-lines");
  }
  if (other.length > 0) wrong.push("the press also wrote " + JSON.stringify(other));
  const compaction = await page.locator(COMPACTION_ROW).first().getAttribute("data-runner-compaction").catch(() => null);
  if (compaction !== "off") wrong.push("the Custom compaction row reads " + compaction + " after the press, not off");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("Tool calls in brief is the next runner row after Custom compaction, reads off with low effort and the takes-effect line, its switch enabled; the press showed on and stayed enabled while the answer was out, sent one PUT {enabled:true} to /call-lines and nothing else, and the row read on");
});
