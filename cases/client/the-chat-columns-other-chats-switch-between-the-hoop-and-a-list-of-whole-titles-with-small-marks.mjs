// protects: src/modules/project-workspace/ChatDesk.tsx, src/modules/project-workspace/ChatDeskList.tsx, src/modules/project-workspace/chatDesk.css, src/modules/sidebar/board/SessionsBoard.tsx, src/modules/sidebar/board/BoardChatRow.tsx, src/modules/sidebar/board/BoardFolder.tsx, src/modules/sidebar/utils/boardDropTarget.ts, src/shared/hooks/useHoopView.ts, src/shared/utils.ts
// writes: none
//
// THE OTHER CHATS BESIDE AN OPEN CHAT, AS A LIST (2026-12-07, Scott, over trial pictures: a list view of the chats on the chat's
// screen; simpler; titles never cut; small timers and indicators; subagent indicators; "ready for integration"). The chat's column
// keeps a choice on the device (`useHoopView('chat')`) with a switch: the hoop round the core, or the board in its `column` view
// under it, told which chat is open. A column row is a small mark of its state, its title whole (no truncation), a short age, its
// state in words only while it works or waits, and a dot per helper; with the home's own pin and menu on it, a folder's count and menu, the project while there is more than one, and New chat, New
// folder and Closed at the list's top as their marks alone (2026-12-07, later: "it's missing pins; make sure nothing else is missing").
// The carry reads any view but the board as stacked.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const DESK = "src/modules/project-workspace/ChatDesk.tsx";
const LIST = "src/modules/project-workspace/ChatDeskList.tsx";
const BOARD = "src/modules/sidebar/board/SessionsBoard.tsx";
const ROW = "src/modules/sidebar/board/BoardChatRow.tsx";
const FOLDER = "src/modules/sidebar/board/BoardFolder.tsx";
const TARGET = "src/modules/sidebar/utils/boardDropTarget.ts";
const HOOK = "src/shared/hooks/useHoopView.ts";
const UTILS = "src/shared/utils.ts";

runCase(async () => {
  const code = {};
  const wrong = [];
  for (const rel of [DESK, LIST, BOARD, ROW, FOLDER, TARGET, HOOK, UTILS]) {
    try { code[rel] = codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { wrong.push(rel + " is not there"); code[rel] = ""; }
  }

  // The desk: the device's choice, its switch, and either the hoop or the board in its column view, told the open chat.
  if (!/useHoopView\('chat'\)/.test(code[DESK])) wrong.push(DESK + " keeps no choice of the device's between the hoop and the list");
  if (!/'chat'/.test(/type HoopViewScreen = [^;]*;/.exec(code[HOOK])?.[0] ?? "")) wrong.push(HOOK + " has no chat screen");
  if (!/<HoopViewSwitch view=\{view\} onChange=\{setView\}/.test(code[DESK])) wrong.push(DESK + " draws no switch between the two");
  if (!/<ChatDeskList sessionId=\{sessionId\} \/>/.test(code[DESK])) wrong.push(DESK + " does not draw the list of chats");
  if (!/<SessionsBoard\b[^>]*onNewChat=\{newChat\}[^>]*onSessionRemoved=\{onSessionDelete\}[^>]*view="column" current=\{sessionId\} \/>/.test(code[LIST])) wrong.push(LIST + " does not draw the home's board in its column view with the home's presses, told the open chat");
  if (!/<SessionsHalo\b/.test(code[DESK])) wrong.push(DESK + " no longer draws the hoop");

  // The board: the column has no starts row, marks the open chat, and is stacked for the carry.
  if (!/\{starts\}/.test(code[BOARD]) || !/START_PRESS\[view === 'column' \? 'mark' : 'worded'\]/.test(code[BOARD])) wrong.push(BOARD + " does not draw New chat, New folder and Closed in the column as their marks alone");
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
  // Nothing of the home's is left out: the pin, the chat's menu, the folder's count and menu, the project.
  if (/!column && <button\s+type="button"\s+data-board-pin/.test(code[ROW]) || !/data-board-pin/.test(code[ROW])) wrong.push(ROW + " leaves the pin out of the column");
  if (/!isEditing && !column/.test(code[ROW])) wrong.push(ROW + " leaves the chat's menu out of the column");
  if (/!column/.test(code[FOLDER])) wrong.push(FOLDER + " leaves a folder's count or menu out of the column");
  if (branch && !/showProject && \([\s\S]*?data-board-project/.test(branch[1])) wrong.push(ROW + "'s column row does not name its project while there is more than one");
  if (!/export function formatShortAge\(/.test(code[UTILS])) wrong.push(UTILS + " has no short age");

  // The core's rings opened: its box grows to hold the whole disc, and what the disc would stand over steps out.
  let css = "";
  try { css = codeOf(fs.readFileSync(path.join(ROOT, "src/modules/project-workspace/chatDesk.css"), "utf8")); } catch { wrong.push("chatDesk.css is not there"); }
  const grown = /\[data-chat-side-view='list'\]:has\(\[data-chat-core-dock='open'\]\) \{ grid-template-rows: (\d+)px/.exec(css);
  if (!grown || Number(grown[1]) < 340) wrong.push("the list view's core box does not grow to hold the opened disc (300 px and its plates)");
  if (!/:has\([^)]*\[data-chat-core-dock='open'\]\) \.chat-desk__switch,/.test(css)) wrong.push("the switch does not step out from under the opened disc");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the chat's column keeps the device's choice between the hoop and a list, with its switch; the list is the board in its column view, told the open chat; a row there is a state mark, its title whole, a short age, its words only while it works or waits and a dot per helper, with the home's pin, menus, counts, project and starts; and the carry reads it as stacked");
});
