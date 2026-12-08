// protects: src/modules/project-workspace/ChatDesk.tsx, src/modules/project-workspace/chatDesk.css, src/modules/sidebar/board/SessionsBoard.tsx, src/modules/sidebar/board/BoardChatRow.tsx, src/modules/sidebar/board/BoardFolder.tsx, src/modules/sidebar/utils/boardDropTarget.ts, src/shared/hooks/useHoopView.ts, src/shared/utils.ts
// writes: none
//
// THE OTHER CHATS BESIDE AN OPEN CHAT, AS A LIST (2026-12-07, Scott, over trial pictures: a list view of the chats on the chat's
// screen; simpler; titles never cut; small timers and indicators; subagent indicators; "ready for integration"). The chat's column
// keeps a choice on the device (`useHoopView('chat')`) with a switch: the hoop round the core, or the board in its `column` view
// under it, told which chat is open. A column row is a small mark of its state, its title whole (no truncation), a short age, its
// state in words only while it works or waits, and a dot per helper; it draws no pin and no menu, and a folder no count or menu.
// The carry reads any view but the board as stacked.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const DESK = "src/modules/project-workspace/ChatDesk.tsx";
const BOARD = "src/modules/sidebar/board/SessionsBoard.tsx";
const ROW = "src/modules/sidebar/board/BoardChatRow.tsx";
const FOLDER = "src/modules/sidebar/board/BoardFolder.tsx";
const TARGET = "src/modules/sidebar/utils/boardDropTarget.ts";
const HOOK = "src/shared/hooks/useHoopView.ts";
const UTILS = "src/shared/utils.ts";

runCase(async () => {
  const code = {};
  const wrong = [];
  for (const rel of [DESK, BOARD, ROW, FOLDER, TARGET, HOOK, UTILS]) {
    try { code[rel] = codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { wrong.push(rel + " is not there"); code[rel] = ""; }
  }

  // The desk: the device's choice, its switch, and either the hoop or the board in its column view, told the open chat.
  if (!/useHoopView\('chat'\)/.test(code[DESK])) wrong.push(DESK + " keeps no choice of the device's between the hoop and the list");
  if (!/'chat'/.test(/type HoopViewScreen = [^;]*;/.exec(code[HOOK])?.[0] ?? "")) wrong.push(HOOK + " has no chat screen");
  if (!/<HoopViewSwitch view=\{view\} onChange=\{setView\}/.test(code[DESK])) wrong.push(DESK + " draws no switch between the two");
  if (!/<SessionsBoard\b[\s\S]*?view="column" current=\{sessionId\} \/>/.test(code[DESK])) wrong.push(DESK + " does not draw the board in its column view, told the open chat");
  if (!/<SessionsHalo\b/.test(code[DESK])) wrong.push(DESK + " no longer draws the hoop");

  // The board: the column has no starts row, marks the open chat, and is stacked for the carry.
  if (!/view !== 'column' && starts/.test(code[BOARD])) wrong.push(BOARD + " draws New chat, New folder and Closed in the column");
  if (!/isCurrent=\{current !== null && current === chat\.sessionId\}/.test(code[BOARD])) wrong.push(BOARD + " does not tell a row it is the open chat");
  if (!/getAttribute\('data-board-view'\) !== 'board'/.test(code[TARGET])) wrong.push(TARGET + " does not read the column as stacked");

  // The row in the column: its own branch, with the mark, the whole title, the short age and the helpers' dots; no pin, no menu.
  const branch = /\) : column \? \(([\s\S]*?)\) : listed \? \(/.exec(code[ROW]);
  if (!branch) wrong.push(ROW + " has no column form");
  else {
    if (!/data-board-mark=\{state\}/.test(branch[1])) wrong.push(ROW + "'s column row has no mark of its state");
    if (/\btruncate\b[^"']*["'][^>]*>\{row\.sessionTitle\}|truncate[^>]*titleTone/.test(branch[1])) wrong.push(ROW + "'s column row cuts its title");
    if (!/\[overflow-wrap:anywhere\][^>]*>\{row\.sessionTitle\}/.test(branch[1])) wrong.push(ROW + "'s column row does not write its title whole");
    if (!/formatShortAge\(row\.lastActivity\)/.test(branch[1])) wrong.push(ROW + "'s column row has no short age");
    if (!/data-board-helpers=\{subagents\.length\}/.test(branch[1])) wrong.push(ROW + "'s column row has no dots for its helpers");
    if (!/columnWords !== null &&/.test(branch[1])) wrong.push(ROW + "'s column row writes its state always, not only while it works or waits");
  }
  if (!/\{!column && <button\s+type="button"\s+data-board-pin/.test(code[ROW])) wrong.push(ROW + " draws the pin in the column");
  if (!/\{!isEditing && !column && \(/.test(code[ROW])) wrong.push(ROW + " draws the chat's menu in the column");
  if (!/\{!column && <span className="ast-hrule-end" data-board-folder-count/.test(code[FOLDER]) || !/folder !== null && !isEditing && !column/.test(code[FOLDER])) wrong.push(FOLDER + " draws a folder's count or menu in the column");
  if (!/export function formatShortAge\(/.test(code[UTILS])) wrong.push(UTILS + " has no short age");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the chat's column keeps the device's choice between the hoop and a list, with its switch; the list is the board in its column view, told the open chat; a row there is a state mark, its title whole, a short age, its words only while it works or waits and a dot per helper, with no pin or menu; and the carry reads it as stacked");
});
