// protects: src/modules/station/StationShell.tsx, src/modules/station/StationKaylee.tsx, src/modules/station/StationStage.tsx, src/modules/station/context/StationContext.tsx, src/modules/station/stationScene.css, src/modules/project-workspace/PlacesCorner.tsx
// writes: none
//
// KAYLEE STATION'S WAY BACK IS EVERY PAGE'S (2026-12-06, Scott: does the chat's fix cover the station's back button too? normalize how
// we navigate, and remove the way Kaylee's core opens home when pressed at the station). The station draws every head's back arrow at
// its head's start (`PlacesCorner`'s `back`, held it shows the trail of places), and Escape presses the same step: the panel's last
// thing first, then the panel put away, then the way back every head takes (`useWayBack`), never the sessions home picked by the
// station itself. The arrow names where it goes (the thing before on the panel, from the station's `backTo`). The panel draws no back
// of its own, Kaylee's core at the station is the page's talk press and no way home, and in one column with a thing on the panel the companion's row
// stands under the head's presses, not under the arrow.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const SHELL = "src/modules/station/StationShell.tsx";
const KAYLEE = "src/modules/station/StationKaylee.tsx";
const STAGE = "src/modules/station/StationStage.tsx";
const CONTEXT = "src/modules/station/context/StationContext.tsx";
const SCENE = "src/modules/station/stationScene.css";
const CORNER = "src/modules/project-workspace/PlacesCorner.tsx";

runCase(async () => {
  const code = {};
  const wrong = [];
  for (const rel of [SHELL, KAYLEE, STAGE, CONTEXT, SCENE, CORNER]) {
    try { code[rel] = codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { wrong.push(rel + " is not there"); code[rel] = ""; }
  }

  // The corner draws the head's back arrow: named by what it is handed, pressed to its step, held for the trail of places.
  const arrow = /<Button\b[^>]*data-places-corner-back[\s\S]*?>/.exec(code[CORNER]);
  if (!arrow) wrong.push(CORNER + " draws no back arrow (data-places-corner-back)");
  else {
    if (!arrow[0].includes("{...HOLDS_TRAIL}")) wrong.push(CORNER + "'s back arrow is not held for the trail of places (HOLDS_TRAIL)");
    if (!arrow[0].includes("onClick={back.onBack}")) wrong.push(CORNER + "'s back arrow does not press the step it is handed");
    if (!arrow[0].includes("aria-label={back.label}")) wrong.push(CORNER + "'s back arrow does not say the name it is handed");
  }

  // The shell hands it the station's step, and Escape presses the same step.
  if (!/useWayBack\(\)/.test(code[SHELL])) wrong.push(SHELL + " does not take the way back every head takes (useWayBack)");
  if (!/<PlacesCorner\b[^>]*\bback=\{\{\s*label:\s*backLabel,\s*onBack:\s*stepBack\s*\}\}/.test(code[SHELL])) wrong.push(SHELL + " does not hand the head's corner its back arrow (back: backLabel, stepBack)");
  const step = /const stepBack = useCallback\(\(\) => \{([\s\S]*?)\}, \[/.exec(code[SHELL]);
  if (!step) wrong.push(SHELL + " has no one step back (stepBack)");
  else {
    const panelBack = step[1].indexOf("back()");
    const panelAway = step[1].indexOf("setFocus(null)");
    const leave = step[1].indexOf("wayBack.go()");
    if (panelBack < 0 || panelAway < 0 || leave < 0 || !(panelBack < panelAway && panelAway < leave)) {
      wrong.push(SHELL + "'s step back is not, in order, the panel's last thing, the panel put away, the way back");
    }
  }
  const escape = /if \(event\.key === 'Escape'\) \{([\s\S]*?)\n\s{6}\}/.exec(code[SHELL]);
  if (!escape || !escape[1].includes("stepBack()")) wrong.push(SHELL + "'s Escape does not press the step back");
  if (/openHome\(/.test(code[SHELL])) wrong.push(SHELL + " still picks the sessions home itself (openHome)");
  if (!/backTo\.label/.test(code[SHELL])) wrong.push(SHELL + "'s back arrow does not name the thing before on the panel (backTo.label)");
  if (!/backTo:\s*stage\.stack\.at\(-1\)/.test(code[CONTEXT])) wrong.push(CONTEXT + " does not say what Back returns to (backTo)");

  // Kaylee's core at the station is the talk press and no way out, and the panel has no back of its own.
  const core = /<CompanionCore\b[\s\S]*?\/>/.exec(code[KAYLEE]);
  if (!core) wrong.push(KAYLEE + " draws no CompanionCore");
  else if (!/\bonPress=\{talk\.toggle\}/.test(core[0])) wrong.push(KAYLEE + "'s core's body is not the page's talk press (talk.toggle)");
  if (/onHome/.test(code[KAYLEE])) wrong.push(KAYLEE + " is still handed a way home (onHome)");
  if (/data-station-stage-back|ArrowLeft|onBack/.test(code[STAGE])) wrong.push(STAGE + " still draws a back of the panel's own");

  // In one column with a thing on the panel, the companion's row stands under the head's presses.
  for (const arrangement of ["compact", "phone"]) {
    const rule = new RegExp(`\\[data-station-arrangement='${arrangement}'\\] \\[data-station-scene='staged'\\] \\[data-station-kaylee-cell\\][^{]*\\{[^}]*padding-top:\\s*[1-9]`);
    if (!rule.test(code[SCENE])) wrong.push(`${SCENE} lets the companion's row run under the head's presses in the ${arrangement} arrangement with a thing on the panel`);
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the station's head draws every head's back arrow, which steps the panel back, puts it away, then takes the way back, and Escape presses it; it names where it goes; Kaylee's core there is the talk press, the panel has no back of its own, and in one column the companion's row stands under the presses");
});
