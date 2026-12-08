// protects: src/modules/project-workspace/home/WorkspaceHome.tsx, src/modules/sidebar/board/SessionsBoard.tsx, src/modules/sidebar/board/BoardFolder.tsx, src/modules/sidebar/board/BoardChatRow.tsx, src/modules/sidebar/utils/boardDropTarget.ts, src/shared/hooks/useHoopView.ts
// writes: none
//
// THE SESSIONS HOME'S LIST IS THE BOARD ITSELF, LAID OUT ANOTHER WAY (2026-12-04). The home keeps its choice on the device as Bugs and
// Cerberus do (`useHoopView('home')`, the screen named in its union) and draws the kit's switch in its head (`HoopViewSwitch`), handing
// the sessions board `view`. The board draws the same folders (`BoardFolder`) and the same rows (`BoardChatRow`) in both, each handed
// `layout={view}`, so every press, verb and carry is one code; its root says `data-board-view={view}`. The list is the compact view
// (2026-12-04, Scott: do away with the windows): its row draws no tile (`SessionTile`) and writes its state in words with no pointer
// near it (its words carry no hover-hidden opacity), and a folder carried over another lands above or below it: `boardFolderTargetAt`
// reads the board's `data-board-view` and compares the pointer's y in the list, its x on the board.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const HOOK = "src/shared/hooks/useHoopView.ts";
const HOME = "src/modules/project-workspace/home/WorkspaceHome.tsx";
const BOARD = "src/modules/sidebar/board/SessionsBoard.tsx";
const ROW = "src/modules/sidebar/board/BoardChatRow.tsx";
const TARGET = "src/modules/sidebar/utils/boardDropTarget.ts";

runCase(async () => {
  const code = {};
  const wrong = [];
  for (const rel of [HOOK, HOME, BOARD, ROW, TARGET]) {
    try { code[rel] = codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { wrong.push(rel + " is not there"); code[rel] = ""; }
  }

  const screens = /type\s+HoopViewScreen\s*=\s*([^;]+);/.exec(code[HOOK]);
  if (!screens || !/['"]home['"]/.test(screens[1])) wrong.push(HOOK + "'s screens do not name the home");

  const home = code[HOME];
  if (!/useHoopView\(\s*['"]home['"]\s*\)/.test(home)) wrong.push(HOME + " keeps no choice of its own (useHoopView('home'))");
  const head = /<header\b[\s\S]*?<\/header>/.exec(home);
  if (!head || !/<HoopViewSwitch\b/.test(head[0])) wrong.push(HOME + " draws no HoopViewSwitch in its head");
  if (!/<SessionsBoard\b[^>]*\bview=\{/.test(home)) wrong.push(HOME + " hands the sessions board no view");

  const board = code[BOARD];
  if (!/data-board-view=\{view\}/.test(board)) wrong.push(BOARD + "'s root does not say its view");
  // Each draw whole, from its tag to its close: a prop's arrow (`=>`) would end a tag read up to its first `>`.
  const folders = (board.match(/<BoardFolder\b[\s\S]*?<\/BoardFolder>/g) ?? []).filter((draw) => /layout=\{view\}/.test(draw)).length;
  if (folders !== 2) wrong.push(`${BOARD} hands its view to ${folders} of its two BoardFolder draws`);
  if (!/<BoardChatRow\b[\s\S]*?layout=\{view\}[\s\S]*?\/>/.test(board)) wrong.push(BOARD + " hands its rows no layout");
  if (!/<BoardChatRow\b[\s\S]*?dragProps=\{dragProps\}[\s\S]*?\/>/.test(board)) wrong.push(BOARD + "'s rows lost the carry");

  const row = code[ROW];
  const listBranch = /listed \? \(([\s\S]*?)\) : \(/.exec(row);
  if (!listBranch) wrong.push(ROW + " has no row of its own for the list");
  else {
    const words = /<span\s+data-board-words[^>]*>/.exec(listBranch[1]);
    if (!words) wrong.push(ROW + "'s list row writes no words");
    else if (/opacity-0/.test(words[0])) wrong.push(ROW + "'s list row hides its words until a pointer comes");
    if (!/data-board-age/.test(listBranch[1])) wrong.push(ROW + "'s list row writes no age");
    if (/<SessionTile\b/.test(listBranch[1])) wrong.push(ROW + "'s list row still draws its tile");
  }

  const target = code[TARGET];
  const folderTarget = /export function boardFolderTargetAt[\s\S]*?\n}/.exec(target);
  if (!folderTarget) wrong.push(TARGET + " has no boardFolderTargetAt");
  else {
    if (!/getAttribute\(\s*['"]data-board-view['"]\s*\)\s*(===\s*['"]list['"]|!==\s*['"]board['"])/.test(folderTarget[0])) wrong.push("boardFolderTargetAt does not read the board's view");
    if (!/\by\s*<\s*found\.box\.top\s*\+\s*found\.box\.height\s*\/\s*2/.test(folderTarget[0])) wrong.push("boardFolderTargetAt does not read before or after by the pointer's y");
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the home keeps its own choice and draws the switch in its head; the board hands its view to both folder draws and its rows (carry kept); the list's row draws no tile and writes its words unhidden and its age; a folder is carried up or down by y in the list");
});
