// protects: src/shared/hooks/useStayInWindow.ts, src/modules/chat/transcript/PinnedSubagents.tsx, src/modules/chat/hooks/useComposerMenuAnchor.ts, src/modules/chat/composer/ComposerMenuPrimitives.tsx
// writes: none
//
// NO POP-UP OUT OF VIEW, AND A FINISHED HELPER LEAVES (2026-12-08, Scott: selecting a subagent in a chat draws its window where it
// cannot be seen; make sure no pop-up window is drawn out of view; make the subagent bubbles disappear when completed). A helper's
// card stood over its dot whatever room was there, and beside the chat at a desk the dot is at the window's top. The card, and
// every menu over the chat's line, now stand under their trigger where there is no room over it, are never taller than their room,
// and are held in the window by one net (`useStayInWindow`). A helper that finished stays a few seconds and leaves by itself.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const NET = "src/shared/hooks/useStayInWindow.ts";
const CARD = "src/modules/chat/transcript/PinnedSubagents.tsx";
const ANCHOR = "src/modules/chat/hooks/useComposerMenuAnchor.ts";
const MENU = "src/modules/chat/composer/ComposerMenuPrimitives.tsx";

runCase(async () => {
  const code = {};
  const wrong = [];
  for (const rel of [NET, CARD, ANCHOR, MENU]) {
    try { code[rel] = codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { wrong.push(rel + " is not there"); code[rel] = ""; }
  }

  // The net: measured against the window it is drawn in, moved by `translate`, again when it or the window changes size.
  if (!/export function useStayInWindow\(/.test(code[NET])) wrong.push(NET + " has no useStayInWindow");
  for (const need of ["innerWidth", "innerHeight", "style.translate", "new ResizeObserver(", "addEventListener('resize'"]) if (!code[NET].includes(need)) wrong.push(`${NET} lacks ${need}`);

  // The helper's card: under its dot where there is no room over it, never taller than its room, and under the net.
  if (!/roomOver < CARD_ROOM_OVER && roomUnder > roomOver/.test(code[CARD])) wrong.push(CARD + " never stands the card under its dot");
  if (!/top: Math\.round\(dot\.bottom \+ CARD_EDGE\)/.test(code[CARD]) || !/top: place\.top/.test(code[CARD])) wrong.push(CARD + " does not place a card under its dot by its top");
  if (/maxHeight: Math\.max\(160,/.test(code[CARD])) wrong.push(CARD + " still gives the card 160 px where its room is less");
  if (!/useStayInWindow\(menuRef, pickedRow !== null && place !== null, hostWindow\)/.test(code[CARD])) wrong.push(CARD + " does not hold the card in the window");

  // The menus over the line: the same.
  if (!/const under = roomOver < MIN_ROOM_OVER && roomUnder > roomOver;/.test(code[ANCHOR])) wrong.push(ANCHOR + " never stands a menu under its trigger");
  if (!/useStayInWindow\(menuRef, isOpen && anchor !== null, hostWindow\)/.test(code[ANCHOR])) wrong.push(ANCHOR + " does not hold a menu in the window");
  if (!/top: anchor\.top/.test(code[MENU])) wrong.push(MENU + " does not place a menu by its top");

  // A helper that finished leaves by itself; one that failed or was stopped is not among those that leave.
  if (!/FINISHED_LINGER_MS = \d+/.test(code[CARD])) wrong.push(CARD + " keeps a finished helper until dismissed");
  if (!/const rows = allRows\.filter\(\(row\) => stateOf\(row\) !== 'finished' \|\| \(atWork\.has\(rowId\(row\)\) && !gone\.has\(rowId\(row\)\)\)\);/.test(code[CARD])) wrong.push(CARD + " does not take a finished helper off the orbit (and only a finished one)");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("a helper's card and the menus over the chat's line stand under their trigger where there is no room over it, never taller than their room, and one net holds them in the window; a helper that finished stays a few seconds and leaves, one that failed or was stopped stays");
});
