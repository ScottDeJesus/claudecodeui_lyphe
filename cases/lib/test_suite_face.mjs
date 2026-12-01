// The Test Suite face (src/modules/test-suite) opened for a case in the checks browser: withPage's page reloaded with the
// app socket handed on both ways (the page's presence reports and the server's own test_suite_changed frames held back, so
// only the frames a case sends reach the face), GET /api/test-suite and /api/test-suite/cases answered and counted by the
// case's own functions, and document.visibilityState read from a flag the case flips (setHidden). Nothing is written.
// rewrites is a probe's fault: it serves one source module of the dev client with one pattern replaced, to show a case can
// fail; a case never passes it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { api, withPage } from "./app.mjs";
import { CannotRun } from "./case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const APP_SOCKET = /\/ws(\?|$)/;
const PRESENCE_FRAME = "chat.presence";
const HELD_BACK = new Set(["test_suite_changed"]);
const SUMMARY = "/api/test-suite";
const CASES = "/api/test-suite/cases";
export const WAIT_MS = 20000;
export const QUIET_MS = 1500;

const parse = function (frame) {
  if (typeof frame !== "string") return null;
  try { return JSON.parse(frame); } catch (error) { return null; }
};
const json = function (body) { return { status: 200, contentType: "application/json", body: JSON.stringify(body) }; };
export const firstLine = function (error) { return String((error && error.message) || error).split("\n")[0].slice(0, 200); };

let english = null;
/** A word of the screen, as en/common.json holds it. */
export function word(key) {
  if (english === null) english = JSON.parse(fs.readFileSync(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  const value = key.split(".").reduce(function (at, part) { return at == null ? undefined : at[part]; }, english);
  if (typeof value !== "string") throw new CannotRun("en/common.json holds no word at " + key + " — another case judges the screen's words");
  return value;
}

/** The running server's own summary: the shape every fake of a case starts from. */
export async function liveSummary() {
  const answer = await api(SUMMARY);
  if (answer.status !== 200 || !answer.json || typeof answer.json.at !== "number") throw new CannotRun("the running server answered " + answer.status + " for GET " + SUMMARY + " — another case judges the route");
  return answer.json;
}

/** One row as the running server lists it. */
export async function liveRow() {
  const answer = await api(CASES + "?limit=1");
  const row = answer.json && Array.isArray(answer.json.rows) ? answer.json.rows[0] : undefined;
  if (answer.status !== 200 || !row) throw new CannotRun("the running server answered " + answer.status + " with no row for GET " + CASES + "?limit=1");
  return row;
}

export function emptyPage(query) { return { at: Date.now(), total: 0, offset: Number(query.offset || 0), rows: [] }; }

/** The page, reloaded with the socket and the two routes in the case's hands. */
export async function openSuiteHost(t, options) {
  const o = options || {};
  const page = await withPage(t, { viewport: o.viewport || { width: 1440, height: 900 } });
  const sockets = [];
  await page.routeWebSocket(APP_SOCKET, function (socket) {
    sockets.push(socket);
    const server = socket.connectToServer();
    socket.onMessage(function (frame) { if (parse(frame)?.type !== PRESENCE_FRAME) server.send(frame); });
    server.onMessage(function (frame) { if (!HELD_BACK.has(parse(frame)?.kind)) socket.send(frame); });
  });
  // The app's service worker fetches the client's modules, out of a page route's reach: a fault is routed on the context,
  // and the worker is let go first so the reload asks the network.
  if ((o.rewrites || []).length > 0) {
    await page.evaluate(async function () {
      if (!navigator.serviceWorker) return;
      for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
    });
  }
  for (const fault of o.rewrites || []) {
    await page.context().route(function (url) { return url.pathname === fault.file; }, async function (route) {
      const headers = Object.assign({}, route.request().headers());
      delete headers["if-none-match"];
      delete headers["if-modified-since"];
      const response = await route.fetch({ headers: headers });
      const body = (await response.text()).replace(new RegExp(fault.pattern), fault.to);
      return route.fulfill({ status: 200, contentType: "text/javascript", body: body });
    });
  }
  const summaryReads = [];
  const casesReads = [];
  await page.route(function (url) { return url.pathname === SUMMARY || url.pathname === CASES; }, async function (route) {
    const url = new URL(route.request().url());
    const query = Object.fromEntries(url.searchParams);
    if (url.pathname === SUMMARY) {
      summaryReads.push({ at: Date.now(), query: query });
      return o.summary ? route.fulfill(json(o.summary(summaryReads.length))) : route.continue();
    }
    casesReads.push({ at: Date.now(), query: query });
    return o.cases ? route.fulfill(json(o.cases(query))) : route.continue();
  });
  await page.addInitScript(function () {
    Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: function () { return window.__suiteCaseHidden ? "hidden" : "visible"; } });
    Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: function () { return window.__suiteCaseHidden === true; } });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  const rail = await page.locator('[data-place="autopilot"]').first().waitFor({ timeout: 60000 }).then(function () { return true; }, function () { return false; });
  if (!rail) throw new CannotRun("after the reload the places rail drew no Autopilot mark within 60 s — never a finding of this case");
  for (const until = Date.now() + 10000; sockets.length === 0 && Date.now() < until;) await page.waitForTimeout(100);
  if (sockets.length === 0) throw new CannotRun("the page opened no app socket for the case to speak on");
  return {
    page: page, sockets: sockets, summaryReads: summaryReads, casesReads: casesReads,
    frame: function () { const frame = JSON.stringify({ kind: "test_suite_changed", at: Date.now() }); for (const socket of sockets) socket.send(frame); },
  };
}

/** Autopilot's strip, the tab row under its head. */
export function strip(page) { return page.getByRole("tablist", { name: "Autopilot" }); }

/** Autopilot's mark, then the strip's Test Suite, until the face has drawn a reading. */
export async function openFace(page) {
  await page.locator('[data-place="autopilot"]').first().click({ timeout: WAIT_MS });
  const tab = strip(page).getByRole("tab", { name: "Test Suite" });
  await tab.waitFor({ timeout: WAIT_MS });
  await tab.click();
  await page.locator('[data-test-suite="read"]').first().waitFor({ timeout: WAIT_MS });
}

/** The strip's Bugs, until the Test Suite pane is gone. */
export async function leaveForBugs(page) {
  await strip(page).getByRole("tab", { name: "Bugs" }).click({ timeout: WAIT_MS });
  await page.locator("[data-test-suite]").first().waitFor({ state: "detached", timeout: WAIT_MS });
}

/** The page's visibility as the app reads it, with the visibilitychange a browser sends. */
export async function setHidden(page, hidden) {
  await page.evaluate(function (h) { window.__suiteCaseHidden = h; document.dispatchEvent(new Event("visibilitychange")); }, hidden);
}

/** Waits until reads holds count (or WAIT_MS), then QUIET_MS more, and answers how many it holds. */
export async function settle(page, reads, count, quietMs) {
  const until = Date.now() + WAIT_MS;
  while (reads.length < count && Date.now() < until) await page.waitForTimeout(100);
  await page.waitForTimeout(quietMs === undefined ? QUIET_MS : quietMs);
  return reads.length;
}
