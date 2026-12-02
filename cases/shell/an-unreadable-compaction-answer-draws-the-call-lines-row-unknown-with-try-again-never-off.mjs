// protects: src/modules/settings/tabs/agents-settings/sections/content/RunnerCallLinesRow.tsx, src/shared/hooks/useCustomCompactionSwitch.ts, src/modules/i18n/locales/en/settings.json
// writes: none
//
// compaction-call-lines, phase 5 (seam E): no position is not OFF. While the server cannot answer the switch, the Tool
// calls in brief row says in words that its position is unknown and holds the retry where its switch would be, writing
// nothing; once the server answers again, the retry draws the position it answered.
//
// Every /api/settings/custom-compaction request is answered here (a context route): first 500, then callLines true.
// Nothing reaches the server and no flag file is written.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { until } from "../lib/agents_settings.mjs";

const SWITCH_ROUTE = /\/api\/settings\/custom-compaction(\/call-lines)?\/?(\?|$)/;
const ROW = ".modal-backdrop [data-runner-call-lines]";
const ON = { enabled: true, callLines: true, linesEffort: "low", model: "claude-haiku-4-5", effort: "medium", ready: true, why: "" };
const RETRY = /try again|retry/i;

const json = (status, body) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();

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
  let healthy = false;
  const writes = [];
  await page.context().route(SWITCH_ROUTE, (route) => {
    const request = route.request();
    if (request.method() !== "GET") {
      writes.push({ method: request.method(), path: new URL(request.url()).pathname });
      return route.fulfill(json(500, { error: "athena case: no write is expected" }));
    }
    return route.fulfill(healthy ? json(200, ON) : json(500, { error: "athena case: the server could not read the switch" }));
  });
  await openRunnerRows(page);
  const row = page.locator(ROW).first();
  const position = async () => ((await row.count()) > 0 ? await row.getAttribute("data-runner-call-lines") : null);
  const words = async () => ((await row.count()) > 0 ? clean(await row.innerText()) : "");
  const unknownSaid = await until(async () => (await position()) === "unknown" && /could not be read/i.test(await words()), 15000);
  if (!unknownSaid) {
    return broken("while the server answers 500 the row reads data-runner-call-lines=" + (await position()) + " saying: " + (await words()).slice(0, 220));
  }
  await row.scrollIntoViewIfNeeded();
  const wrong = [];
  if (!/not the same as off/i.test(await words())) wrong.push("the unknown row does not say it is not the same as off: " + (await words()).slice(0, 200));
  if ((await row.getByRole("switch").count()) > 0) wrong.push("the unknown row still draws a switch");
  const retry = row.getByRole("button", { name: RETRY }).first();
  if ((await retry.count()) === 0) return broken("the unknown row holds no Try again button: " + (await words()).slice(0, 200));
  healthy = true;
  if ((await position()) === "unknown") await retry.click({ timeout: 10000 });
  if (!(await until(async () => (await position()) === "on", 10000))) wrong.push("after Try again over an answer of callLines true the row reads " + (await position()));
  const toggle = row.getByRole("switch").first();
  if ((await toggle.count()) === 0) wrong.push("after the answer the row draws no switch");
  else if (!(await toggle.isChecked().catch(() => false))) wrong.push("after the answer the switch is not on");
  if (writes.length > 0) wrong.push("the page wrote while the switch was unknown: " + JSON.stringify(writes));
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("while the server answered 500 the row read unknown, said its position could not be read and is not off, drew Try again and no switch, and wrote nothing; Try again over callLines true drew it on with its switch");
});
