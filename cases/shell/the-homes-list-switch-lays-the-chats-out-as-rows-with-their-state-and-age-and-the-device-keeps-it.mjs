// The sessions home as a list. With the home's feed answered as two folders and a chat in none (the page's own GET
// /api/providers/sessions/recent replaced, so nothing is written), the switch at the head's end (`[data-hoop-view-switch]`, named
// "List view", the one Bugs and Cerberus have) turns the board's columns into the list: the board's root says
// `data-board-view="list"`, each folder is a section headed by its name and its count (`[data-board-folder-count]`), and every chat is
// one compact line with no tile (`[data-session-tile]`, the board's small window, is not drawn in the list; Scott, 2026-12-04) that
// writes its state in words with no pointer near it (`[data-board-words]`, shown, where the board waits for a hover), its project
// while the chats are in more than one (`[data-board-project]`), and how long since it last moved (`[data-board-age]`: "2h ago" for a
// chat last active two hours back). The choice is the device's: a reload opens on the list again, and a second press of the switch is
// the board, whose rows draw their tiles again and write no age.
//
// protects: src/modules/project-workspace/home/WorkspaceHome.tsx, src/modules/sidebar/board/, src/modules/sidebar/hooks/useMinuteTick.ts, src/shared/hooks/useHoopView.ts, src/shared/ui/HoopViewSwitch.tsx
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const DESKTOP = { width: 1440, height: 900 };
const HOME_PATH = "/home"; // src/shared/constants.ts, SESSIONS_HOME_PATH
const HOME = "[data-workspace-home]"; // WorkspaceHome.tsx's root
const BOARD = `${HOME} [data-sessions-board]`; // SessionsBoard.tsx's root, with data-board-view
const SWITCH = `${HOME} [data-hoop-view-switch]`; // HoopViewSwitch.tsx, at the home's head's end
const ROW = `${BOARD} [data-board-row]`; // BoardChatRow.tsx, one per chat
const WAIT_MS = 60000;
const now = Date.now();
const ago = (minutes) => new Date(now - minutes * 60000).toISOString();

/** A chat as the feed names it. */
const chat = (sessionId, sessionTitle, projectDisplayName, minutes) => ({
  sessionId, provider: "claude", projectId: `case-${projectDisplayName}`, projectDisplayName, sessionTitle,
  lastActivity: ago(minutes), icon: null, unread: false, pinned: true,
});
const CHATS = [
  chat("case-home-list-a", "Case list: first", "alpha", 120),
  chat("case-home-list-b", "Case list: second", "alpha", 5),
  chat("case-home-list-c", "Case list: third", "beta", 60 * 30),
  chat("case-home-list-d", "Case list: loose", "beta", 2),
];
const LAYOUT = [
  { kind: "folder", folderId: "case-folder-one", name: "Case one", collapsed: false, sessionIds: ["case-home-list-a", "case-home-list-b"] },
  { kind: "folder", folderId: "case-folder-two", name: "Case two", collapsed: false, sessionIds: ["case-home-list-c"] },
  { kind: "chat", sessionId: "case-home-list-d" },
];

/** What the page draws now: the board's form, its rows, and what the list writes on each. */
function readHome(page) {
  return page.evaluate(({ board, row }) => {
    const root = document.querySelector(board);
    const shown = (element) => element !== null && element.getClientRects().length > 0 && getComputedStyle(element).opacity !== "0";
    return {
      view: root?.getAttribute("data-board-view") ?? null,
      rows: [...document.querySelectorAll(row)].map((each) => ({
        id: each.getAttribute("data-board-row"),
        tile: each.querySelector("[data-session-tile]") !== null,
        words: shown(each.querySelector("[data-board-words]")),
        project: shown(each.querySelector("[data-board-project]")),
        age: each.querySelector("[data-board-age]")?.textContent?.trim() ?? null,
      })),
      counts: [...document.querySelectorAll(`${board} [data-board-folder-count]`)].map((each) => each.textContent?.trim()),
    };
  }, { board: BOARD, row: ROW });
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: DESKTOP });
  await page.route(/\/api\/providers\/sessions\/recent/, (route) => route.fulfill({
    json: { success: true, data: { conversations: CHATS, layout: LAYOUT, total: CHATS.length, hasMore: false } },
  }));
  await page.evaluate(() => localStorage.removeItem("hoop-view:home"));
  await page.goto(new URL(HOME_PATH, page.url()).href, { waitUntil: "domcontentloaded" });
  await page.locator(ROW).first().waitFor({ timeout: WAIT_MS });

  const before = await readHome(page);
  if (before.view !== "board") return broken(`the home opened as "${before.view}" with no choice kept, not the board`);
  if (before.rows.some((row) => row.age !== null)) return broken("the board writes an age on its rows");
  if (before.rows.some((row) => !row.tile)) return broken("a board row draws no tile");

  const press = page.locator(SWITCH);
  if ((await press.count()) !== 1) return broken(`the home's head holds ${await press.count()} list switches, not one`);
  await press.click();
  await page.locator(`${BOARD}[data-board-view="list"]`).waitFor({ timeout: WAIT_MS });
  if ((await press.getAttribute("aria-pressed")) !== "true") return broken("the switch is not pressed while the home is a list");
  await page.mouse.move(2, 2);

  const listed = await readHome(page);
  const wrong = [];
  if (listed.rows.length !== CHATS.length) wrong.push(`${listed.rows.length} rows for ${CHATS.length} chats`);
  if (listed.counts.join(",") !== "2,1,1") wrong.push(`the folders count ${listed.counts.join(", ") || "nothing"}, not 2, 1 and 1`);
  for (const row of listed.rows) {
    if (row.tile) wrong.push(`${row.id} still draws its tile`);
    if (!row.words) wrong.push(`${row.id} writes no state with no pointer near it`);
    if (!row.project) wrong.push(`${row.id} writes no project while the chats are in two`);
  }
  const first = listed.rows.find((row) => row.id === "case-home-list-a");
  if (first?.age !== "2h ago") wrong.push(`the chat last active two hours back reads "${first?.age}", not "2h ago"`);
  if (wrong.length > 0) return broken(`as a list: ${wrong.join("; ")}`);

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(ROW).first().waitFor({ timeout: WAIT_MS });
  const kept = await readHome(page);
  if (kept.view !== "list") return broken(`a reload opened the home as "${kept.view}", not the list it was left as`);

  await page.locator(SWITCH).click();
  await page.locator(`${BOARD}[data-board-view="board"]`).waitFor({ timeout: WAIT_MS });
  const back = await readHome(page);
  if (back.rows.some((row) => row.age !== null || !row.tile)) return broken("back on the board, a row writes an age or draws no tile");
  return held(`the switch turned the board into ${listed.rows.length} tile-less rows under ${listed.counts.length} heads, each writing its state, project and age ("${first.age}"); a reload kept the list, and a second press was the board with its tiles`);
});
