// protects: src/modules/sidebar/board/SessionsBoard.tsx, src/modules/project-workspace/home/WorkspaceHome.tsx
// writes: none
//
// THE SESSIONS HOME'S OWN PRESSES STAND AT THE TOP OF ITS BOARD (2026-12-04, Scott: up top; then on the left; then down below the
// feature ring, over the first folder). The board draws New chat, New folder and Closed once, first of all it draws and ahead of the
// feed's states, so they stand whatever the feed answers, over the first folder in line with the folders' names (both 13 px in);
// nothing of them is drawn after the last folder or in the empty board, and none goes to the home's head, which keeps the menu's press
// and the list's switch.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const HOME = "src/modules/project-workspace/home/WorkspaceHome.tsx";
const BOARD = "src/modules/sidebar/board/SessionsBoard.tsx";
const FOLDER = "src/modules/sidebar/board/BoardFolder.tsx";
const PRESSES = ["data-board-new-chat", "data-board-new-folder", "data-board-closed"];

runCase(async () => {
  const code = {};
  const wrong = [];
  for (const rel of [HOME, BOARD, FOLDER]) {
    try { code[rel] = codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { wrong.push(rel + " is not there"); code[rel] = ""; }
  }

  const board = code[BOARD];
  const starts = /const starts = \(([\s\S]*?)\n  \);/.exec(board);
  if (!starts) wrong.push(BOARD + " has no row of its own presses (starts)");
  else {
    for (const mark of PRESSES) if (!starts[1].includes(mark)) wrong.push(`${BOARD}'s presses hold no ${mark}`);
    if (!/pl-\[13px\]/.test(starts[1])) wrong.push(BOARD + "'s presses do not stand 13 px in, in line with the folders' names");
  }
  if (!/ml-\[13px\]/.test(code[FOLDER])) wrong.push(FOLDER + "'s head no longer stands 13 px in, where the presses line up with it");
  for (const mark of PRESSES) {
    const count = board.split(mark).length - 1;
    if (count !== 1) wrong.push(`${BOARD} spells ${mark} ${count} times, not once`);
  }
  if (/<HeadTools\b/.test(board)) wrong.push(BOARD + " draws its presses into a head (HeadTools)");
  const drawn = board.split("{starts}").length - 1;
  if (drawn !== 1) wrong.push(`${BOARD} draws its presses ${drawn} times, not once`);
  else {
    const at = board.indexOf("{starts}");
    const states = board.indexOf("hasError && items.length === 0");
    const folders = board.indexOf("folders.map(");
    if (!(at < states && at < folders)) wrong.push(`${BOARD} draws its presses inside the feed's states or after its folders, not first`);
  }

  const home = code[HOME];
  if (/HeadToolsPlace|HeadToolsProvider/.test(home)) wrong.push(HOME + " draws a place in its head for the board's presses");
  const head = /<header\b[\s\S]*?<\/header>/.exec(home);
  if (!head) wrong.push(HOME + " has no head");
  else if (PRESSES.some((mark) => head[0].includes(mark))) wrong.push(HOME + "'s head draws one of the board's presses");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the board draws New chat, New folder and Closed once, first and ahead of the feed's states, 13 px in as the folders' heads are; the home's head draws none of them");
});
