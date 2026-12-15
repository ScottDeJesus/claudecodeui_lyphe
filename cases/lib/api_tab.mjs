// api_tab.mjs — Settings → API & Tokens on a signed-in page, with its two lists and every write answered by the page itself.
//
// Usage (cases/shell/<name>.mjs):
//   import { SIZES, answerCredentials, openApiTab, reopenApiTab, windowText, words, KEY_ROW, TOKEN_ROW } from "../lib/api_tab.mjs";
//   const page = await withPage(t, { viewport });
//   const door = await answerCredentials(page, { keys: (method, path, body) => ({ status, body }), creds: ..., });   // "abort" ends a request unanswered
//   await openApiTab(page);   // the Settings window on its API & Tokens tab, the first answer in
//
// NOTHING IS WRITTEN. /api/settings/api-keys and /api/settings/credentials are answered here, reads and writes alike, by a route on the
// browser CONTEXT (a service worker's own fetch is seen there, a page route would let it through). `door.requests` holds each request, { method, path, body }.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WAIT_MS = 30000;
const RAIL_SETTINGS = ':is(nav[aria-label="Views"] button[aria-label="Settings"], [data-places-rail-nav] button[data-place="settings"])';
const HOME_MENU = 'button[aria-label="Menu"]';
export const WINDOW = ".modal-backdrop";
export const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const KEYS = /\/api\/settings\/api-keys(\/|\?|$)/;
const CREDS = /\/api\/settings\/credentials(\/|\?|$)/;
const NOW = new Date().toISOString();

export const KEY_ROW = { id: "case-key-1", key_name: "Case key", api_key: "ck_case...1234", created_at: NOW, last_used: null, is_active: true };
export const TOKEN_ROW = { id: "case-cred-1", credential_name: "Case token", description: null, created_at: NOW, is_active: true };

export const words = JSON.parse(fs.readFileSync(path.join(REPO, "src/modules/i18n/locales/en/settings.json"), "utf8")).apiKeys;
export const flat = (s) => String(s ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
export const windowText = async (page) => flat(await page.locator(WINDOW).first().innerText().catch(() => ""));

const bodyOf = (request) => { try { return request.postDataJSON(); } catch { return request.postData(); } };

/** Answer both lists. Each handler is (method, pathname, body) => { status, body } or "abort"; a GET with none answers the one row. */
export async function answerCredentials(page, { keys, creds }) {
  const requests = [];
  const handle = (own, fallbackGet) => async (route) => {
    const request = route.request();
    const method = request.method();
    const pathname = new URL(request.url()).pathname;
    const body = method === "GET" ? null : bodyOf(request);
    requests.push({ method, path: pathname, body });
    const answer = own ? own(method, pathname, body) : null;
    if (answer === "abort") return route.abort("failed");
    const given = answer ?? (method === "GET" ? { status: 200, body: fallbackGet } : { status: 500, body: { success: false, error: "case: unscripted write" } });
    return route.fulfill({ status: given.status, contentType: "application/json", body: JSON.stringify(given.body) });
  };
  await page.context().route(KEYS, handle(keys, { apiKeys: [KEY_ROW] }));
  await page.context().route(CREDS, handle(creds, { credentials: [TOKEN_ROW] }));
  return { requests };
}

/** Wait until `read()` is truthy or `ms` passes; resolves to the last reading. */
export async function until(read, ms = 8000) {
  const end = Date.now() + ms;
  let seen = await read();
  while (!seen && Date.now() < end) { await new Promise((r) => setTimeout(r, 150)); seen = await read(); }
  return seen;
}

async function openSettings(page) {
  await page.locator(`${RAIL_SETTINGS}:visible, ${HOME_MENU}:visible`).first().waitFor({ timeout: WAIT_MS });
  if ((await page.locator(`${RAIL_SETTINGS}:visible`).count()) > 0) await page.locator(`${RAIL_SETTINGS}:visible`).first().click({ timeout: WAIT_MS });
  else {
    await page.locator(`${HOME_MENU}:visible`).first().click();
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click({ timeout: WAIT_MS });
  }
}

const pressTab = (page, label) => page.locator(`${WINDOW} button:visible`).filter({ hasText: label }).first().click({ timeout: WAIT_MS });

/** Wait for the tab's loading line to go and the answers to settle. */
async function settled(page) {
  await until(async () => !(await windowText(page)).includes(words.loading), 15000);
  await page.waitForTimeout(700);
}

/** Open Settings on its API & Tokens tab and wait for the lists' first answer to be drawn. */
export async function openApiTab(page) {
  await openSettings(page);
  await pressTab(page, "API & Tokens");
  await settled(page);
}

/** Leave the tab and come back, which mounts it afresh; a state the tab kept in itself is gone. */
export async function reopenApiTab(page) {
  await pressTab(page, "Appearance");
  await page.waitForTimeout(400);
  await pressTab(page, "API & Tokens");
  await settled(page);
}

/** The row that holds the named item: its first press is the toggle, its last the delete. */
export const rowOf = (page, name) =>
  page.locator(WINDOW).getByText(name, { exact: true }).first().locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " justify-between ")][1]');
