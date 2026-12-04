// The sessions home's own presses stand in its head (Scott, 2026-12-04: put those up top, then: on the left, the list view on the
// right). With the home's feed answered as one folder and a chat in none (the page's own GET /api/providers/sessions/recent replaced),
// New chat, New folder and Closed (`[data-board-new-chat]`, `[data-board-new-folder]`, `[data-board-closed]`) stand in the home's head
// (`[data-workspace-home] header`), in that order in its first half, and the list's switch (`[data-hoop-view-switch]`) alone in its
// second, on the board and in the list alike; none of them is drawn on the board itself (`[data-sessions-board]`), so they are in reach
// however long the board or the list grows. At a desk each writes its word and is as tall as the switch. Closed opens the closed chats
// (`[data-board-closed-dialog]`); New folder asks the server for a folder (its POST /api/providers/simple-list/folders is answered
// here, so nothing is written).
//
// protects: src/modules/project-workspace/home/WorkspaceHome.tsx, src/modules/sidebar/board/SessionsBoard.tsx, src/shared/context/HeadToolsContext.tsx
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const DESKTOP = { width: 1440, height: 900 };
const HOME_PATH = "/home"; // src/shared/constants.ts, SESSIONS_HOME_PATH
const HOME = "[data-workspace-home]"; // WorkspaceHome.tsx's root
const HEAD = `${HOME} header`; // WorkspaceHome.tsx's head
const BOARD = `${HOME} [data-sessions-board]`; // SessionsBoard.tsx's root, with data-board-view
const SWITCH = `${HOME} [data-hoop-view-switch]`; // HoopViewSwitch.tsx, at the head's end
const ROW = `${BOARD} [data-board-row]`; // BoardChatRow.tsx, one per chat
const PRESSES = ["data-board-new-chat", "data-board-new-folder", "data-board-closed"]; // SessionsBoard.tsx's own presses, in order
const FOLDERS_ROUTE = /\/api\/providers\/simple-list\/folders(\?|$)/; // src/shared/api.ts, simpleList.createFolder
const WAIT_MS = 60000;
const now = Date.now();
const ago = (minutes) => new Date(now - minutes * 60000).toISOString();

/** A chat as the feed names it. */
const chat = (sessionId, sessionTitle, minutes) => ({
  sessionId, provider: "claude", projectId: "case-head", projectDisplayName: "head", sessionTitle,
  lastActivity: ago(minutes), icon: null, unread: false, pinned: true,
});
const CHATS = [
  chat("case-home-head-a", "Case head: first", 30),
  chat("case-home-head-b", "Case head: second", 90),
  chat("case-home-head-c", "Case head: loose", 5),
];
const LAYOUT = [
  { kind: "folder", folderId: "case-head-folder", name: "Case head", collapsed: false, sessionIds: ["case-home-head-a", "case-home-head-b"] },
  { kind: "chat", sessionId: "case-home-head-c" },
];

/** Where each of the home's own presses stands now, and the switch after them. */
function readHead(page) {
  return page.evaluate(({ head, board, switchMark, presses }) => {
    const headBox = document.querySelector(head);
    const boardBox = document.querySelector(board);
    const at = (element) => {
      if (element === null) return null;
      const box = element.getBoundingClientRect();
      const word = element.querySelector("span");
      return {
        inHead: headBox?.contains(element) ?? false,
        onBoard: boardBox?.contains(element) ?? false,
        x: Math.round(box.left),
        right: Math.round(box.right),
        height: Math.round(box.height),
        word: word !== null && word.getClientRects().length > 0 && word.getBoundingClientRect().width > 1 ? word.textContent?.trim() : null,
      };
    };
    return {
      view: boardBox?.getAttribute("data-board-view") ?? null,
      presses: presses.map((mark) => ({ mark, ...(at(document.querySelector(`[${mark}]`)) ?? { missing: true }) })),
      drawn: presses.map((mark) => document.querySelectorAll(`[${mark}]`).length),
      switchAt: at(document.querySelector(switchMark)),
      // The middle of the head's row, between its padding: the presses stand before it, the switch after it.
      middle: headBox === null ? null : (() => {
        const box = headBox.getBoundingClientRect();
        const style = getComputedStyle(headBox);
        return Math.round((box.left + parseFloat(style.paddingLeft) + box.right - parseFloat(style.paddingRight)) / 2);
      })(),
    };
  }, { head: HEAD, board: BOARD, switchMark: SWITCH, presses: PRESSES });
}

/** What is wrong with the presses as they stand, in the view named. */
function wrongWith(read, view) {
  const wrong = [];
  read.drawn.forEach((count, index) => { if (count !== 1) wrong.push(`${PRESSES[index]} is drawn ${count} times`); });
  for (const press of read.presses) {
    if (press.missing) { wrong.push(`${press.mark} is not drawn`); continue; }
    if (!press.inHead) wrong.push(`${press.mark} is not in the home's head`);
    if (press.onBoard) wrong.push(`${press.mark} is still on the board`);
    if (!press.word) wrong.push(`${press.mark} writes no word at a desk`);
    if (read.switchAt && press.height !== read.switchAt.height) wrong.push(`${press.mark} is ${press.height} px tall, the switch ${read.switchAt.height}`);
  }
  const xs = [...read.presses.map((press) => press.x ?? -1), read.switchAt?.x ?? -1];
  if (xs.some((x, index) => index > 0 && x <= xs[index - 1])) wrong.push(`the presses and the switch stand at x ${xs.join(", ")}, not in order`);
  const last = read.presses[read.presses.length - 1];
  if (read.middle === null || !(last.right < read.middle)) wrong.push(`the presses end at x ${last.right}, not in the head's first half (its middle at ${read.middle})`);
  if (read.middle === null || !(read.switchAt && read.switchAt.x > read.middle)) wrong.push(`the switch stands at x ${read.switchAt?.x}, not in the head's second half`);
  return wrong.length === 0 ? null : `on the ${view}: ${wrong.join("; ")}`;
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: DESKTOP });
  await page.route(/\/api\/providers\/sessions\/recent/, (route) => route.fulfill({
    json: { success: true, data: { conversations: CHATS, layout: LAYOUT, total: CHATS.length, hasMore: false } },
  }));
  // New folder's write, answered as the server would and kept to be read back; any other call to the route goes on.
  const asked = [];
  await page.route(FOLDERS_ROUTE, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    asked.push(route.request().postData());
    return route.fulfill({ json: { success: true, data: { folderId: "case-head-new-folder" } } });
  });
  await page.evaluate(() => localStorage.removeItem("hoop-view:home"));
  await page.goto(new URL(HOME_PATH, page.url()).href, { waitUntil: "domcontentloaded" });
  await page.locator(ROW).first().waitFor({ timeout: WAIT_MS });
  await page.locator(`${HEAD} [${PRESSES[2]}]`).waitFor({ timeout: WAIT_MS });

  const onBoard = await readHead(page);
  if (onBoard.view !== "board") return broken(`the home opened as "${onBoard.view}" with no choice kept, not the board`);
  const boardWrong = wrongWith(onBoard, "board");
  if (boardWrong) return broken(boardWrong);

  await page.locator(SWITCH).click();
  await page.locator(`${BOARD}[data-board-view="list"]`).waitFor({ timeout: WAIT_MS });
  const inList = await readHead(page);
  const listWrong = wrongWith(inList, "list");
  if (listWrong) return broken(listWrong);

  await page.locator(`${HEAD} [data-board-closed]`).click();
  const dialog = page.locator("[data-board-closed-dialog]");
  try {
    await dialog.waitFor({ state: "visible", timeout: WAIT_MS });
  } catch {
    return broken("Closed, pressed in the head, opened no closed chats");
  }
  await page.keyboard.press("Escape");
  try {
    await dialog.waitFor({ state: "hidden", timeout: WAIT_MS });
  } catch {
    return broken("the closed chats stayed up after Escape");
  }

  await page.locator(`${HEAD} [data-board-new-folder]`).click();
  const deadline = Date.now() + 15000;
  while (asked.length === 0 && Date.now() < deadline) await page.waitForTimeout(100);
  if (asked.length !== 1) return broken(`New folder, pressed in the head, asked the server for ${asked.length} folders, not one`);

  const words = inList.presses.map((press) => press.word).join(", ");
  return held(`New chat, New folder and Closed stand at the start of the home's head and its switch alone at the end, on the board and in the list (${words}), none on the board; Closed opened the closed chats and New folder asked for one folder`);
});
