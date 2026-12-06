// A chat's head stands in the chat's own surface, and the back arrow goes to the last place stood on (Scott, 2026-12-06: move the
// back arrow with the chat's name, and the follow-ups' count, into the header of the chat panel; make back go to the last screen,
// its old way was unexpected). At a desk (1440x900), with the sessions home's feed answered as two chats of the case's own (the
// page's GET /api/providers/sessions/recent replaced, each chat's GET /api/providers/sessions/<id> answered with its project and
// title, the first chat's GET /api/followups answered with three next steps), the case presses the first chat on the home. Its head
// (`[data-chat-head]`) is drawn once, first in the chat's surface (`.chat-desk__main`, beside the column `[data-chat-side]`), with
// its back arrow, its name and the follow-ups' switch (`[data-session-followups-switch]`) inside it. Then the walk: from the chat
// to the Roadmap by the palette's "Go to Roadmap" (Ctrl+K); the Roadmap's back arrow names the chat, and Escape (which presses it)
// goes back to the chat; the chat's back arrow then names Home, not the Roadmap just left, and its press goes to the sessions home.
// Any other write the page makes for the case's chats is answered here, so nothing is written.
//
// protects: src/modules/project-workspace/ChatDesk.tsx, src/modules/project-workspace/ChatHead.tsx, src/modules/project-workspace/context/PlacesContext.tsx, src/modules/project-workspace/ScreenHead.tsx
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const DESKTOP = { width: 1440, height: 900 };
const HOME_PATH = "/home"; // src/shared/constants.ts, SESSIONS_HOME_PATH
const HOME = "[data-workspace-home]"; // WorkspaceHome.tsx's root
const ROW = `${HOME} [data-board-row]`; // BoardChatRow.tsx / SessionTile.tsx, one per chat
const CHAT_HEAD = "[data-chat-head]"; // ChatHead.tsx
const CHAT_BACK = `${CHAT_HEAD} [data-chat-head-back]`;
const SURFACE = ".chat-desk__main"; // ChatDesk.tsx, the chat's surface
const SIDE = "[data-chat-side]"; // ChatDesk.tsx, the column beside it at a desk
const FOLLOWUPS = "[data-session-followups-switch]"; // SessionFollowupsSwitch.tsx
const SCREEN_HEAD = "[data-screen-head]"; // ScreenHead.tsx
const SCREEN_BACK = `${SCREEN_HEAD} [data-screen-head-back]`;
const WAIT_MS = 60000;
const now = new Date().toISOString();

const PROJECT = { projectId: "case-way-back", path: "/tmp/case-way-back", fullPath: "/tmp/case-way-back", displayName: "way back", isStarred: false };
const CHATS = [
  { sessionId: "0ca5eba0-0000-4000-8000-00000000000a", title: "Case way back: first" },
  { sessionId: "0ca5eba0-0000-4000-8000-00000000000b", title: "Case way back: second" },
];
const IDS = CHATS.map((chat) => chat.sessionId);
const FEED = {
  conversations: CHATS.map(({ sessionId, title }) => ({
    sessionId, provider: "claude", projectId: PROJECT.projectId, projectDisplayName: PROJECT.displayName, sessionTitle: title,
    lastActivity: now, icon: null, unread: false, pinned: true,
  })),
  layout: [{ kind: "folder", folderId: "case-way-back-folder", name: "Case way back", collapsed: false, sessionIds: IDS }],
  total: CHATS.length,
  hasMore: false,
};
const STEPS = [1, 2, 3].map((id) => ({ id, kind: "next", text: `Case step ${id}`, state: "open", createdAt: now, updatedAt: now, doneAt: null, closedBy: null, closedFor: null }));

/** Where the reader stands: the page's address, whether the home is up, the head drawn and what its back arrow names. */
function readPlace(page) {
  return page.evaluate(({ home, heads }) => {
    const shown = (el) => el !== null && el.getClientRects().length > 0;
    const head = heads.map((selector) => document.querySelector(selector)).find(shown) ?? null;
    return {
      path: window.location.pathname,
      home: shown(document.querySelector(home)),
      head: head === null ? null : head.hasAttribute("data-chat-head") ? "chat" : "screen",
      title: head?.querySelector("h1")?.textContent?.trim() ?? null,
      back: head?.querySelector("[data-chat-head-back], [data-screen-head-back]")?.getAttribute("aria-label") ?? null,
    };
  }, { home: HOME, heads: [CHAT_HEAD, SCREEN_HEAD] });
}

/** What is wrong with where the chat's head stands, at a desk. */
function readHead(page) {
  return page.evaluate(({ head, surface, side, back, followups }) => {
    const wrong = [];
    const heads = document.querySelectorAll(head);
    if (heads.length !== 1) wrong.push(`${heads.length} chat heads are drawn, not one`);
    const el = heads[0] ?? null;
    const box = document.querySelector(surface);
    if (el === null || box === null) return [...wrong, "no chat head or no chat surface"];
    if (box.firstElementChild !== el) wrong.push("the chat's head is not the first thing in the chat's surface");
    const h = el.getBoundingClientRect();
    const s = box.getBoundingClientRect();
    if (h.left < s.left || h.right > s.right || h.top < s.top || h.bottom > s.bottom) wrong.push(`the head (${Math.round(h.left)},${Math.round(h.top)}) stands outside the surface (${Math.round(s.left)},${Math.round(s.top)})`);
    const column = document.querySelector(side);
    if (column === null) wrong.push("no column beside the chat at a desk");
    else if (column.getBoundingClientRect().top > h.top) wrong.push("the column beside the chat starts under the head, as if a head stood over the desk");
    if (el.querySelector(back) === null) wrong.push("the back arrow is not in the chat's head");
    if (el.querySelector("h1") === null) wrong.push("the chat's name is not in the chat's head");
    if (el.querySelector(followups) === null) wrong.push("the follow-ups' switch is not in the chat's head");
    return wrong;
  }, { head: CHAT_HEAD, surface: SURFACE, side: SIDE, back: CHAT_BACK, followups: FOLLOWUPS });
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
  await page.route(/\/api\/followups\?session=/, (route) => (route.request().url().includes(IDS[0]) ? route.fulfill({ json: { success: true, data: STEPS } }) : route.fallback()));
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

  await page.goto(new URL(HOME_PATH, page.url()).href, { waitUntil: "domcontentloaded" });
  await page.locator(ROW).first().waitFor({ timeout: WAIT_MS });

  // The first chat, from the home.
  await page.locator(`${ROW}[data-board-row="${IDS[0]}"]`).first().click();
  const atChat = await waitForPlace(page, (place) => place.head === "chat" && place.title === CHATS[0].title);
  if (atChat.head !== "chat" || atChat.title !== CHATS[0].title) return broken(`pressing the first chat on the home did not open it: ${JSON.stringify(atChat)}`);
  await page.locator(`${CHAT_HEAD} ${FOLLOWUPS}`).waitFor({ timeout: WAIT_MS }).catch(() => {});
  const headWrong = await readHead(page);
  if (headWrong.length > 0) return broken(headWrong.join("; "));

  // To the Roadmap by the palette.
  await page.keyboard.press("Control+k");
  const roadmap = page.getByRole("option", { name: "Go to Roadmap" });
  try {
    await roadmap.waitFor({ timeout: WAIT_MS });
  } catch {
    return broken("the palette offered no Go to Roadmap");
  }
  await roadmap.click();
  const atScreen = await waitForPlace(page, (place) => place.head === "screen");
  if (atScreen.head !== "screen") return broken(`Go to Roadmap left the reader at ${JSON.stringify(atScreen)}`);
  if (atScreen.back !== CHATS[0].title) return broken(`on the Roadmap the back arrow names "${atScreen.back}", not the chat just left ("${CHATS[0].title}")`);

  // Escape presses the screen's back arrow: back to the chat.
  await page.locator(SCREEN_HEAD).click({ position: { x: 600, y: 10 } }).catch(() => {});
  await page.keyboard.press("Escape");
  const backAtChat = await waitForPlace(page, (place) => place.head === "chat");
  if (backAtChat.head !== "chat" || backAtChat.title !== CHATS[0].title) return broken(`Escape on the Roadmap went to ${JSON.stringify(backAtChat)}, not back to the chat`);
  if (backAtChat.back !== "Home") return broken(`back at the chat its arrow names "${backAtChat.back}", not Home: a second step back would go forward to where the reader just was`);

  // The chat's back arrow: to the home.
  await page.locator(CHAT_BACK).click();
  const atHome = await waitForPlace(page, (place) => place.home && place.path === HOME_PATH);
  if (!atHome.home || atHome.path !== HOME_PATH) return broken(`the chat's back arrow went to ${JSON.stringify(atHome)}, not the sessions home`);

  return held(`the chat's head stands first in its own surface beside the column, holding its back arrow, its name and the follow-ups' switch; from the chat the Roadmap's back arrow named the chat and Escape went back to it, whose arrow then named Home and went there`);
});
