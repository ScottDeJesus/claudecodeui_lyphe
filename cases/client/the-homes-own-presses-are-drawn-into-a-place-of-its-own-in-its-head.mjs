// protects: src/modules/project-workspace/home/WorkspaceHome.tsx, src/modules/sidebar/board/SessionsBoard.tsx, src/shared/context/HeadToolsContext.tsx
// writes: none
//
// THE SESSIONS HOME'S OWN PRESSES STAND IN ITS HEAD (2026-12-04, Scott: put those up top; then on the left, the list view on the right).
// The board draws New chat, New folder and Closed into the head's place for a page's own presses (`HeadTools`), once and ahead of the
// feed's states, so they stand whatever the feed answers; nothing of them is drawn after the last folder or in the empty board. The home
// keeps a place of its own: a `HeadToolsProvider` round both its head and its board, with the place (`HeadToolsPlace`) at its head's
// start side and the list's switch alone at the end (`ml-auto`), so the board's presses never go to the head of the page held under the
// home, which has its own place in the shell's provider.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const HOME = "src/modules/project-workspace/home/WorkspaceHome.tsx";
const BOARD = "src/modules/sidebar/board/SessionsBoard.tsx";
const PRESSES = ["data-board-new-chat", "data-board-new-folder", "data-board-closed"];

runCase(async () => {
  const code = {};
  const wrong = [];
  for (const rel of [HOME, BOARD]) {
    try { code[rel] = codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { wrong.push(rel + " is not there"); code[rel] = ""; }
  }

  const board = code[BOARD];
  const tools = /<HeadTools>([\s\S]*?)<\/HeadTools>/.exec(board);
  if (!tools) wrong.push(BOARD + " draws nothing into the head (HeadTools)");
  else for (const mark of PRESSES) if (!tools[1].includes(mark)) wrong.push(`${BOARD}'s head presses hold no ${mark}`);
  for (const mark of PRESSES) {
    const count = board.split(mark).length - 1;
    if (count !== 1) wrong.push(`${BOARD} spells ${mark} ${count} times, not once`);
  }
  const drawn = board.split("{starts}").length - 1;
  if (drawn !== 1) wrong.push(`${BOARD} draws its presses ${drawn} times, not once`);
  else if (board.indexOf("{starts}") > board.indexOf("hasError && items.length === 0")) wrong.push(`${BOARD} draws its presses inside the feed's states, not ahead of them`);

  const home = code[HOME];
  const provider = /<HeadToolsProvider>([\s\S]*?)<\/HeadToolsProvider>/.exec(home);
  if (!provider) wrong.push(HOME + " keeps no head place of its own (HeadToolsProvider)");
  else {
    if (!/<header\b/.test(provider[1])) wrong.push(HOME + "'s own HeadToolsProvider is not round its head");
    if (!/<SessionsBoard\b/.test(provider[1])) wrong.push(HOME + "'s own HeadToolsProvider is not round its board");
  }
  const head = /<header\b[\s\S]*?<\/header>/.exec(home);
  if (!head) wrong.push(HOME + " has no head");
  else {
    const place = head[0].indexOf("<HeadToolsPlace");
    const pushed = head[0].indexOf("ml-auto");
    const switchAt = head[0].indexOf("<HoopViewSwitch");
    if (place < 0) wrong.push(HOME + "'s head has no place for the board's presses (HeadToolsPlace)");
    else if (pushed < 0 || switchAt < 0 || !(place < pushed && pushed < switchAt)) wrong.push(HOME + "'s head does not draw the board's presses at its start and push the list's switch alone to its end");
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the board draws New chat, New folder and Closed once, into the head, ahead of the feed's states; the home keeps a place of its own round its head and its board, at the head's start, its list switch alone at the end");
});
