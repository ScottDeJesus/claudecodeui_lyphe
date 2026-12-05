// The sessions home's own presses stand at the top of its board (Scott, 2026-12-04: up top; then on the left; then down below the
// feature ring, over the first folder). With the home's feed answered as one folder and a chat in none (the page's own GET
// /api/providers/sessions/recent replaced), New chat, New folder and Closed (`[data-board-new-chat]`, `[data-board-new-folder]`,
// `[data-board-closed]`) stand on the board (`[data-sessions-board]`), in that order, under the home's head (`[data-workspace-home]
// header`, where the roadmap's circle rests) and over the first folder's head (`[data-board-folder-handle]`), the first of them in line
// with it; the head keeps only the list's switch (`[data-hoop-view-switch]`). So it stands on the board and in the list alike. At a desk
// each writes its word. Closed opens the closed chats (`[data-board-closed-dialog]`); New folder asks the server for a folder (its POST
// /api/providers/simple-list/folders is answered here, so nothing is written).
//
// protects: src/modules/sidebar/board/SessionsBoard.tsx, src/modules/project-workspace/home/WorkspaceHome.tsx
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
const FIRST_FOLDER_HEAD = `${BOARD} [data-board-folder-handle]`; // BoardFolder.tsx, a folder's head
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

/** Where each of the home's own presses stands now, beside the head, the first folder's head and the switch. */
function readPresses(page) {
  return page.evaluate(({ head, board, firstFolderHead, switchMark, presses }) => {
    const headBox = document.querySelector(head);
    const boardBox = document.querySelector(board);
    const folderHead = document.querySelector(firstFolderHead);
    const switchPress = document.querySelector(switchMark);
    const at = (element) => {
      if (element === null) return null;
      const box = element.getBoundingClientRect();
      const word = element.querySelector("span");
      return {
        inHead: headBox?.contains(element) ?? false,
        onBoard: boardBox?.contains(element) ?? false,
        left: Math.round(box.left),
        top: Math.round(box.top),
        bottom: Math.round(box.bottom),
        word: word !== null && word.getClientRects().length > 0 && word.getBoundingClientRect().width > 1 ? word.textContent?.trim() : null,
      };
    };
    return {
      view: boardBox?.getAttribute("data-board-view") ?? null,
      presses: presses.map((mark) => ({ mark, ...(at(document.querySelector(`[${mark}]`)) ?? { missing: true }) })),
      drawn: presses.map((mark) => document.querySelectorAll(`[${mark}]`).length),
      headBottom: headBox === null ? null : Math.round(headBox.getBoundingClientRect().bottom),
      folderHead: folderHead === null ? null : { left: Math.round(folderHead.getBoundingClientRect().left), top: Math.round(folderHead.getBoundingClientRect().top) },
      switchInHead: switchPress !== null && (headBox?.contains(switchPress) ?? false),
    };
  }, { head: HEAD, board: BOARD, firstFolderHead: FIRST_FOLDER_HEAD, switchMark: SWITCH, presses: PRESSES });
}

/** What is wrong with the presses as they stand, in the view named. */
function wrongWith(read, view) {
  const wrong = [];
  read.drawn.forEach((count, index) => { if (count !== 1) wrong.push(`${PRESSES[index]} is drawn ${count} times`); });
  if (!read.switchInHead) wrong.push("the list's switch is not in the home's head");
  if (read.folderHead === null) wrong.push("no folder's head is drawn");
  for (const press of read.presses) {
    if (press.missing) { wrong.push(`${press.mark} is not drawn`); continue; }
    if (press.inHead) wrong.push(`${press.mark} is still in the home's head`);
    if (!press.onBoard) wrong.push(`${press.mark} is not on the board`);
    if (!press.word) wrong.push(`${press.mark} writes no word at a desk`);
    if (read.headBottom !== null && press.top < read.headBottom) wrong.push(`${press.mark} starts at y ${press.top}, inside the head (it ends at ${read.headBottom})`);
    if (read.folderHead !== null && press.bottom > read.folderHead.top) wrong.push(`${press.mark} ends at y ${press.bottom}, under the first folder's head (y ${read.folderHead.top})`);
  }
  const lefts = read.presses.map((press) => press.left ?? -1);
  if (lefts.some((x, index) => index > 0 && x <= lefts[index - 1])) wrong.push(`the presses stand at x ${lefts.join(", ")}, not in order`);
  if (read.folderHead !== null && Math.abs(lefts[0] - read.folderHead.left) > 1) wrong.push(`New chat starts at x ${lefts[0]}, the first folder's head at ${read.folderHead.left}`);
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

  const onBoard = await readPresses(page);
  if (onBoard.view !== "board") return broken(`the home opened as "${onBoard.view}" with no choice kept, not the board`);
  const boardWrong = wrongWith(onBoard, "board");
  if (boardWrong) return broken(boardWrong);

  await page.locator(SWITCH).click();
  await page.locator(`${BOARD}[data-board-view="list"]`).waitFor({ timeout: WAIT_MS });
  const inList = await readPresses(page);
  const listWrong = wrongWith(inList, "list");
  if (listWrong) return broken(listWrong);

  await page.locator(`${BOARD} [data-board-closed]`).click();
  const dialog = page.locator("[data-board-closed-dialog]");
  try {
    await dialog.waitFor({ state: "visible", timeout: WAIT_MS });
  } catch {
    return broken("Closed, pressed over the first folder, opened no closed chats");
  }
  await page.keyboard.press("Escape");
  try {
    await dialog.waitFor({ state: "hidden", timeout: WAIT_MS });
  } catch {
    return broken("the closed chats stayed up after Escape");
  }

  await page.locator(`${BOARD} [data-board-new-folder]`).click();
  const deadline = Date.now() + 15000;
  while (asked.length === 0 && Date.now() < deadline) await page.waitForTimeout(100);
  if (asked.length !== 1) return broken(`New folder, pressed over the first folder, asked the server for ${asked.length} folders, not one`);

  const words = inList.presses.map((press) => press.word).join(", ");
  return held(`New chat, New folder and Closed stand on the board under the head and over the first folder, in line with it, on the board and in the list (${words}); the head keeps only the switch; Closed opened the closed chats and New folder asked for one folder`);
});
