// protects: src/modules/project-workspace/ChatDesk.tsx, src/modules/project-workspace/ChatHead.tsx, src/modules/project-workspace/WorkspaceMain.tsx, src/modules/project-workspace/chatDesk.css, src/modules/project-workspace/ScreenHead.tsx, src/modules/kanban/BugHead.tsx, src/modules/project-workspace/context/PlacesContext.tsx
// writes: none
//
// THE CHAT'S HEAD IS THE HEAD OF ITS OWN SURFACE, AND EVERY BACK ARROW GOES TO THE LAST PLACE STOOD ON (2026-12-06, Scott: move the
// back arrow with the chat's name, and the follow-ups' count, into the header of the chat panel; make the back button go back to the
// last screen, its old way was unexpected). The workspace hands the chat's head to the chat's pane (`ChatDesk`'s `head`) and draws
// none over it; the pane draws it first in the chat's surface (`chat-desk__main`), before the chat's body, with the surface's
// hairline under it at a desk. The chat's, the screens' and the Bugs view's heads take their back arrow's name and press from the
// way back (`useWayBack`), which the places' provider keeps (`WayBackProvider`), and none of them picks Kaylee Station or Home itself.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const DESK = "src/modules/project-workspace/ChatDesk.tsx";
const DESK_CSS = "src/modules/project-workspace/chatDesk.css";
const MAIN = "src/modules/project-workspace/WorkspaceMain.tsx";
const PLACES = "src/modules/project-workspace/context/PlacesContext.tsx";
const HEADS = ["src/modules/project-workspace/ChatHead.tsx", "src/modules/project-workspace/ScreenHead.tsx", "src/modules/kanban/BugHead.tsx"];

runCase(async () => {
  const code = {};
  const wrong = [];
  for (const rel of [DESK, DESK_CSS, MAIN, PLACES, ...HEADS]) {
    try { code[rel] = codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { wrong.push(rel + " is not there"); code[rel] = ""; }
  }

  // The pane draws the head first in the surface, before the body.
  const surface = /<div className="chat-desk__main">([\s\S]*?)<\/div>\s*<\/div>/.exec(code[DESK]);
  if (!surface) wrong.push(DESK + " draws no chat surface (chat-desk__main)");
  else {
    const at = surface[1].indexOf("{head}");
    const body = surface[1].indexOf("chat-desk__body");
    if (at < 0) wrong.push(DESK + " does not draw the head it is handed in the chat's surface");
    else if (body < 0 || at > body) wrong.push(DESK + " draws the head after the chat's body, not at the top of its surface");
  }
  if ((code[DESK].match(/\{head\}/g) ?? []).length !== 1) wrong.push(DESK + " draws its head other than once");

  // The workspace hands the head to the pane and draws none over it.
  const heads = code[MAIN].split("<ChatHead").length - 1;
  if (heads !== 1) wrong.push(`${MAIN} draws the chat's head ${heads} times, not once`);
  else {
    const desk = /<ChatDesk\b([\s\S]*?)>\s*\n/.exec(code[MAIN]);
    if (!desk || !desk[1].includes("head=") || !desk[1].includes("<ChatHead")) wrong.push(MAIN + " does not hand the chat's head to the chat's pane (ChatDesk's head)");
  }

  // At a desk the head wears the surface's hairline, and no rule keeps a head to the desk's block over it.
  if (!/\.chat-desk__main\s*>\s*\[data-chat-head\]\s*\{[^}]*border-bottom/.test(code[DESK_CSS])) wrong.push(DESK_CSS + " draws no hairline under the head in the surface");
  if (/data-chat-head-desk/.test(code[DESK_CSS])) wrong.push(DESK_CSS + " still keeps a head over the desk's block (data-chat-head-desk)");

  // Every head's back arrow takes the way back; none picks the station or the home itself.
  for (const rel of HEADS) {
    if (!/useWayBack\(\)/.test(code[rel])) wrong.push(rel + "'s back arrow does not take the way back (useWayBack)");
    if (/cameFrom\(|openHome\(|openStation\(/.test(code[rel])) wrong.push(rel + "'s back arrow still picks Kaylee Station or Home itself");
  }
  if (!/<WayBackProvider value=\{wayBack\}>/.test(code[PLACES])) wrong.push(PLACES + " keeps no way back for the heads (WayBackProvider)");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the chat's head is handed to its pane and drawn first in the chat's surface, with the surface's hairline under it; the chat's, the screens' and the Bugs view's back arrows take the way back the places keep");
});
