// protects: src/modules/session-panel/SessionPanelLayout.tsx, src/modules/session-panel/sessionPanel.css, src/modules/session-panel/SessionPanel.tsx, src/modules/session-panel/SessionPanelProvider.tsx, src/modules/session-panel/context/sessionPanelContext.ts, src/modules/project-workspace/ChatHead.tsx
// writes: none
//
// THE CHAT'S PANEL IS A PANE BESIDE THE TALK (2026-12-07, Scott: the panel in the chat's place is annoying; back from it went home
// and the line being typed was lost; a pop-out at the right he can resize and zoom, the chat still typed into beside it). The layout
// draws the chat first and the open panel at its end with an edge to drag (a separator), in the talk's place only where the pane
// has no room for both; the panel has a zoom and a cross that puts it away; and the chat's back arrow puts an open panel away
// before it takes the way back.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const LAYOUT = "src/modules/session-panel/SessionPanelLayout.tsx";
const CSS = "src/modules/session-panel/sessionPanel.css";
const PANEL = "src/modules/session-panel/SessionPanel.tsx";
const PROVIDER = "src/modules/session-panel/SessionPanelProvider.tsx";
const CONTEXT = "src/modules/session-panel/context/sessionPanelContext.ts";
const HEAD = "src/modules/project-workspace/ChatHead.tsx";

runCase(async () => {
  const code = {};
  const wrong = [];
  for (const rel of [LAYOUT, CSS, PANEL, PROVIDER, CONTEXT, HEAD]) {
    try { code[rel] = codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { wrong.push(rel + " is not there"); code[rel] = ""; }
  }

  // The chat first, the panel at its end, the edge between them a separator the pointer and the keys move.
  const chatAt = code[LAYOUT].indexOf('className="session-panel-chat"');
  const panelAt = code[LAYOUT].indexOf("<SessionPanel />");
  if (chatAt < 0 || panelAt < 0 || chatAt > panelAt) wrong.push(LAYOUT + " does not draw the chat first and the panel at its end");
  const edge = /<div\b[^>]*data-session-panel-edge[\s\S]*?\/>/.exec(code[LAYOUT]);
  if (!edge) wrong.push(LAYOUT + " draws no edge to drag (data-session-panel-edge)");
  else for (const need of ['role="separator"', "onPointerDown=", "onKeyDown=", "aria-valuenow="]) if (!edge[0].includes(need)) wrong.push(`${LAYOUT}'s edge lacks ${need}`);
  if (!/data-panel-fit=\{fit\}/.test(code[LAYOUT])) wrong.push(LAYOUT + " does not say how the panel stands (data-panel-fit)");

  // Beside: both drawn. Over: the panel in the chat's place. Put away: the chat alone.
  if (!/\[data-view='panel'\]\[data-panel-fit='beside'\] > \.session-panel \{[^}]*width: var\(--session-panel-width\)/.test(code[CSS])) wrong.push(CSS + " does not stand the open panel beside the chat at its own width");
  if (/\[data-panel-fit='beside'\] > \.session-panel-chat \{[^}]*display: none/.test(code[CSS])) wrong.push(CSS + " hides the chat while the panel stands beside it");
  if (!/\[data-view='panel'\]\[data-panel-fit='over'\] > \.session-panel-chat \{ display: none; \}/.test(code[CSS])) wrong.push(CSS + " no longer gives a narrow pane's panel the chat's place");

  // The panel's own presses: the zoom and the cross that puts it away.
  for (const mark of ["data-panel-zoom-in", "data-panel-zoom-out", "data-panel-zoom-reset", "data-panel-close"]) if (!code[PANEL].includes(mark)) wrong.push(`${PANEL} draws no ${mark}`);
  if (!/data-panel-close[\s\S]*?onClick=\{\(\) => panel\.setView\('talk'\)\}/.test(code[PANEL])) wrong.push(PANEL + "'s cross does not put the panel away");

  // A version that lands opens the panel only beside the talk; the head's back arrow puts an open panel away first.
  if (!/fit === 'beside'\) \{[\s\S]*?setPanelFront\(sessionId\)/.test(code[PROVIDER])) wrong.push(PROVIDER + " does not open the panel by itself for a new version only where it stands beside the talk");
  if (!/export function useSessionPanelBack\(\)/.test(code[CONTEXT])) wrong.push(CONTEXT + " hands the head no way to put the panel away (useSessionPanelBack)");
  if (!/const goBack = closePanel \?\? wayBack\.go;/.test(code[HEAD]) || !/onClick=\{goBack\}/.test(code[HEAD])) wrong.push(HEAD + "'s back arrow does not put an open panel away before it takes the way back");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the chat is drawn first and its open panel at its end with a separator to drag, in the chat's place only where there is no room for both; the panel has its zoom and its cross; a new version opens it only beside the talk; and the chat's back arrow puts it away before it leaves");
});
