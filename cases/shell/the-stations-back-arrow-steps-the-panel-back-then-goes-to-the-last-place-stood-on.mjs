// Kaylee Station's way back is every page's (Scott, 2026-12-06: does the chat's fix cover the station's back button too? normalize how
// we navigate, and remove the way Kaylee's core opens home when pressed at the station). At a desk (1440x900), with the sessions home's
// feed answered as two chats of the case's own (the page's GET /api/providers/sessions/recent replaced, each chat's GET
// /api/providers/sessions/<id> answered with its project and title) and the station's record in the case's own browser seeded with a
// thing on its panel and one before it (localStorage `kaylee-station`), the case opens the first chat from the home and goes to the
// station by the palette's "Go to Kaylee Station" (Ctrl+K). There the head's back arrow (`[data-places-corner-back]`) steps the panel
// back first: it names the thing before, and its press puts that thing on the panel, the panel drawing no back of its own
// (`[data-station-stage-back]`); then it names Kaylee Station, and Escape (which presses it) puts the panel away; then it names the chat
// the reader came from. Kaylee's core pressed (`[data-station-kaylee-core]`) leaves the reader at the station. The back arrow's press
// then goes to the chat. Any other write the page makes for the case's chats is answered here, so nothing is written.
//
// protects: src/modules/station/StationShell.tsx, src/modules/station/StationKaylee.tsx, src/modules/station/StationStage.tsx, src/modules/project-workspace/PlacesCorner.tsx, src/modules/project-workspace/context/PlacesContext.tsx, src/modules/companion/CompanionCore.tsx
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const DESKTOP = { width: 1440, height: 900 };
const HOME_PATH = "/home"; // src/shared/constants.ts, SESSIONS_HOME_PATH
const STATION_PATH = "/station";
const HOME = "[data-workspace-home]"; // WorkspaceHome.tsx's root
const ROW = `${HOME} [data-board-row]`; // BoardChatRow.tsx / SessionTile.tsx, one per chat
const CHAT_HEAD = "[data-chat-head]"; // ChatHead.tsx
const SHELL = "[data-station-shell]"; // StationShell.tsx
const BACK = `${SHELL} [data-places-corner-back]`; // PlacesCorner.tsx, the station's head
const CORE = `${SHELL} [data-station-kaylee-core]`; // StationKaylee.tsx, the core's body
const STATION_RECORD = "kaylee-station"; // src/modules/station/stationMemory.ts, STATION_STORAGE_KEY
const WAIT_MS = 60000;
const now = new Date().toISOString();

const PROJECT = { projectId: "case-station-back", path: "/tmp/case-station-back", fullPath: "/tmp/case-station-back", displayName: "station back", isStarred: false };
const CHATS = [
  { sessionId: "0ca5eba0-0000-4000-8000-0000000000c1", title: "Case station back: first" },
  { sessionId: "0ca5eba0-0000-4000-8000-0000000000c2", title: "Case station back: second" },
];
const IDS = CHATS.map((chat) => chat.sessionId);
const FEED = {
  conversations: CHATS.map(({ sessionId, title }) => ({
    sessionId, provider: "claude", projectId: PROJECT.projectId, projectDisplayName: PROJECT.displayName, sessionTitle: title,
    lastActivity: now, icon: null, unread: false, pinned: true,
  })),
  layout: [{ kind: "folder", folderId: "case-station-back-folder", name: "Case station back", collapsed: false, sessionIds: IDS }],
  total: CHATS.length,
  hasMore: false,
};
// On the panel: the second chat, with the first before it.
const BEFORE = { kind: "chat", sessionId: IDS[0], label: "Case panel: before" };
const ON = { kind: "chat", sessionId: IDS[1], label: "Case panel: on it" };

/** Where the reader stands: the address, the station's scene, what its panel holds, what its back arrow names, and a chat's head. */
function readPlace(page) {
  return page.evaluate(({ shell, back, chatHead }) => {
    // A page left is held mounted and invisible (`HeldPage`): drawn means boxes and visible.
    const shown = (el) => el !== null && el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
    const station = document.querySelector(shell);
    const arrow = document.querySelector(back);
    const head = document.querySelector(chatHead);
    return {
      path: window.location.pathname,
      station: shown(station),
      scene: station?.querySelector("[data-station-scene]")?.getAttribute("data-station-scene") ?? null,
      panel: station?.querySelector("[data-station-stage-label]")?.textContent?.trim() ?? null,
      back: shown(arrow) ? arrow.getAttribute("aria-label") : null,
      panelBack: station?.querySelectorAll("[data-station-stage-back]").length ?? 0,
      chat: shown(head) ? head.querySelector("h1")?.textContent?.trim() ?? null : null,
    };
  }, { shell: SHELL, back: BACK, chatHead: CHAT_HEAD });
}

/** Waits until the reader stands where `test` says, or the time runs out; returns the last reading. */
async function waitForPlace(page, test) {
  const deadline = Date.now() + WAIT_MS;
  let place = await readPlace(page);
  while (!test(place) && Date.now() < deadline) {
    await page.waitForTimeout(200);
    place = await readPlace(page);
  }
  return place;
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: DESKTOP });
  await page.route(/\/api\/providers\/sessions\/recent/, (route) => route.fulfill({ json: { success: true, data: FEED } }));
  // The case's chats, as the server would name them; every other call about them that is not a read is answered here, written nowhere.
  await page.route(/\/api\//, (route) => {
    const request = route.request();
    const url = request.url();
    const about = IDS.find((id) => url.includes(id) || (request.postData() ?? "").includes(id));
    if (about === undefined) return route.fallback();
    if (request.method() !== "GET") return route.fulfill({ json: { success: true } });
    const details = new RegExp(`/api/providers/sessions/${about}(\\?|$)`).test(url);
    if (!details) return route.fallback();
    const chat = CHATS.find((each) => each.sessionId === about);
    return route.fulfill({ json: { success: true, data: { sessionId: about, provider: "claude", summary: chat.title, createdAt: now, lastActivity: now, project: PROJECT } } });
  });
  // The station's record in this browser: a thing on the panel, and one before it.
  await page.addInitScript(({ key, record }) => {
    try { window.localStorage.setItem(key, JSON.stringify(record)); } catch { /* a store that refuses leaves the panel empty: the case says so below */ }
  }, { key: STATION_RECORD, record: { focus: ON, stack: [BEFORE], scroll: {}, prefs: {} } });

  await page.goto(new URL(HOME_PATH, page.url()).href, { waitUntil: "domcontentloaded" });
  await page.locator(ROW).first().waitFor({ timeout: WAIT_MS });

  // The first chat, from the home.
  await page.locator(`${ROW}[data-board-row="${IDS[0]}"]`).first().click();
  const atChat = await waitForPlace(page, (place) => place.chat === CHATS[0].title);
  if (atChat.chat !== CHATS[0].title) return broken(`pressing the first chat on the home did not open it: ${JSON.stringify(atChat)}`);

  // To the station by the palette.
  await page.keyboard.press("Control+k");
  const station = page.getByRole("option", { name: /^Go to Kaylee Station/ });
  try {
    await station.waitFor({ timeout: WAIT_MS });
  } catch {
    return broken("the palette offered no Go to Kaylee Station");
  }
  await station.click();
  const staged = await waitForPlace(page, (place) => place.station && place.panel === ON.label && place.back !== null);
  if (!staged.station || staged.path !== STATION_PATH) return broken(`Go to Kaylee Station left the reader at ${JSON.stringify(staged)}`);
  if (staged.panel !== ON.label) return broken(`the station opened without the panel its record holds: ${JSON.stringify(staged)}`);
  if (staged.panelBack !== 0) return broken("the panel draws a back of its own beside the head's back arrow");
  if (staged.back !== BEFORE.label) return broken(`with a thing before on the panel the station's back arrow names "${staged.back}", not that thing ("${BEFORE.label}")`);

  // The back arrow: the thing before, on the panel.
  await page.locator(BACK).click();
  const stepped = await waitForPlace(page, (place) => place.panel === BEFORE.label);
  if (stepped.panel !== BEFORE.label || stepped.path !== STATION_PATH) return broken(`the station's back arrow did not put the thing before on the panel: ${JSON.stringify(stepped)}`);
  if (stepped.back !== "Kaylee Station") return broken(`with nothing before on the panel the back arrow names "${stepped.back}", not Kaylee Station (the panel put away)`);

  // Escape presses it: the panel put away.
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
  await page.keyboard.press("Escape");
  const rest = await waitForPlace(page, (place) => place.scene === "rest");
  if (rest.scene !== "rest" || rest.path !== STATION_PATH) return broken(`Escape at the station did not put the panel away: ${JSON.stringify(rest)}`);
  if (rest.back !== CHATS[0].title) return broken(`with the panel away the station's back arrow names "${rest.back}", not the chat the reader came from ("${CHATS[0].title}")`);

  // Kaylee's core at the station is no way out.
  await page.locator(CORE).click();
  await page.waitForTimeout(1500);
  const pressed = await readPlace(page);
  if (pressed.path !== STATION_PATH || !pressed.station) return broken(`pressing Kaylee's core at the station left it: ${JSON.stringify(pressed)}`);

  // The back arrow: to the chat.
  await page.locator(BACK).click();
  const back = await waitForPlace(page, (place) => place.chat === CHATS[0].title && !place.station);
  if (back.chat !== CHATS[0].title || back.station) return broken(`the station's back arrow went to ${JSON.stringify(back)}, not the chat the reader came from`);

  return held(`at the station the head's back arrow named the thing before on the panel and put it there, then named Kaylee Station and Escape put the panel away, then named the chat the reader came from; Kaylee's core pressed stayed at the station, the panel drew no back of its own, and the arrow went back to the chat`);
});
