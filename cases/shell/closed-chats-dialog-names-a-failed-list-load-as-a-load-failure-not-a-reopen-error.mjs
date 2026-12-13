// The sessions home's Closed dialog names a failed LOAD of its list as a load failure, never as a failed reopen (card: Closed
// chats dialog says 'Error reopening session' when only the list failed to load). With the home's feed answered as one chat
// (GET /api/providers/sessions/recent replaced) and GET /api/providers/sessions/archived answered 500, Closed
// (`[data-board-closed]`) is pressed at 1440x900 and at 390x844; the dialog (`[data-board-closed-dialog]`) must show the text
// `archived.loadFailed` holds in the English locale — read from en/sidebar.json, or en/common.json when the key lives there,
// the dialog's two namespaces — and never the reopen error's words nor a "try again" (the dialog has no retry). Every one of the
// 11 locales carries the key in that namespace, and en/sidebar.json keeps messages.reopenSessionError's text for
// useSidebarController.ts, its real caller. Nothing is written: both routes are answered in the page.
//
// protects: src/modules/sidebar/board/ClosedChatsDialog.tsx, src/modules/i18n/locales/en/sidebar.json, src/modules/i18n/locales/
// writes: none

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LOCALES = path.join(REPO, "src/modules/i18n/locales");
const LANGS = ["de", "en", "es", "fr", "it", "ja", "ko", "ru", "tr", "zh-CN", "zh-TW"];
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const HOME_PATH = "/home"; // src/shared/constants.ts, SESSIONS_HOME_PATH
const CLOSED = "[data-sessions-board] [data-board-closed]"; // SessionsBoard.tsx's Closed press
const DIALOG = "[data-board-closed-dialog]"; // ClosedChatsDialog.tsx's DialogFrame
const ARCHIVED_ROUTE = /\/api\/providers\/sessions\/archived(\?|$)/; // src/shared/api.ts, getArchivedSessions
const RECENT_ROUTE = /\/api\/providers\/sessions\/recent/;
const REOPEN_ERROR = "Error reopening session. Please try again."; // en messages.reopenSessionError, kept for its real caller
const LANG_KEY = "i18nextLng"; // the i18n detector's localStorage key
const WAIT_MS = 60000;
const CHATS = [{
  sessionId: "case-closed-load-a", provider: "claude", projectId: "case-closed-load", projectDisplayName: "closed load",
  sessionTitle: "Case closed load", lastActivity: new Date().toISOString(), icon: null, unread: false, pinned: true,
}];

const readLocale = (lang, ns) => {
  try { return JSON.parse(fs.readFileSync(path.join(LOCALES, lang, ns + ".json"), "utf8")); } catch { return null; }
};
const loadFailedIn = (json) => (typeof json?.archived?.loadFailed === "string" ? json.archived.loadFailed.trim() : "");

/** What the locale files hold for the two keys; the faults name the file that fails. */
function readWords() {
  const faults = [];
  const ns = loadFailedIn(readLocale("en", "sidebar")) ? "sidebar" : loadFailedIn(readLocale("en", "common")) ? "common" : null;
  if (ns === null) faults.push("src/modules/i18n/locales/en/sidebar.json (nor en/common.json) has no archived.loadFailed");
  else {
    const missing = LANGS.filter((lang) => !loadFailedIn(readLocale(lang, ns)));
    if (missing.length) faults.push(`src/modules/i18n/locales/{${missing.join(",")}}/${ns}.json have no archived.loadFailed`);
  }
  const want = ns === null ? null : loadFailedIn(readLocale("en", ns));
  if (want !== null && /try again/i.test(want)) faults.push(`en/${ns}.json's archived.loadFailed says "${want}" — the dialog has no retry`);
  const kept = readLocale("en", "sidebar")?.messages?.reopenSessionError;
  if (kept !== REOPEN_ERROR) faults.push(`src/modules/i18n/locales/en/sidebar.json's messages.reopenSessionError reads ${JSON.stringify(kept)}, not its reopen error`);
  return { want, faults };
}

/** The dialog's words after Closed is pressed with the list answering 500, at one size. */
async function dialogWords(t, viewport) {
  const page = await withPage(t, { viewport });
  await page.route(RECENT_ROUTE, (route) => route.fulfill({
    json: { success: true, data: { conversations: CHATS, layout: [{ kind: "chat", sessionId: CHATS[0].sessionId }], total: 1, hasMore: false } },
  }));
  await page.route(ARCHIVED_ROUTE, (route) => route.fulfill({ status: 500, json: { success: false, error: "case: list load failed" } }));
  await page.evaluate((key) => { localStorage.removeItem("hoop-view:home"); localStorage.setItem(key, "en"); }, LANG_KEY);
  await page.goto(new URL(HOME_PATH, page.url()).href, { waitUntil: "domcontentloaded" });
  const press = page.locator(CLOSED).first();
  try { await press.waitFor({ state: "visible", timeout: WAIT_MS }); } catch { return { missing: "drew no Closed press on the home" }; }
  await press.click();
  const dialog = page.locator(DIALOG);
  try { await dialog.waitFor({ state: "visible", timeout: WAIT_MS }); } catch { return { missing: "opened no Closed dialog" }; }
  // The spinner gives way to a sentence once the 500 lands.
  try { await dialog.locator("p").first().waitFor({ state: "visible", timeout: WAIT_MS }); } catch { return { missing: "showed no words after the list's 500" }; }
  return { text: (await dialog.innerText()).replace(/\s+/g, " ").trim() };
}

runCase(async (t) => {
  const { want, faults } = readWords();
  for (const viewport of SIZES) {
    const at = `${viewport.width}x${viewport.height}`;
    const seen = await dialogWords(t, viewport);
    if (seen.missing) { faults.push(`at ${at} the home ${seen.missing}`); continue; }
    const wrong = [];
    if (/reopening session/i.test(seen.text)) wrong.push("the reopen error's words");
    if (/try again/i.test(seen.text)) wrong.push("a \"try again\"");
    if (want !== null && !seen.text.includes(want)) wrong.push(`not archived.loadFailed's "${want}"`);
    if (wrong.length) faults.push(`src/modules/sidebar/board/ClosedChatsDialog.tsx at ${at}: a failed list load shows "${seen.text.slice(0, 120)}" — ${wrong.join(", ")}`);
  }
  if (faults.length) return broken(faults.join(" | "));
  return held(`with the Closed list answering 500 the dialog shows "${want}" at 1440x900 and 390x844, no reopen words and no "try again"; all 11 locales carry archived.loadFailed and en keeps messages.reopenSessionError`);
});