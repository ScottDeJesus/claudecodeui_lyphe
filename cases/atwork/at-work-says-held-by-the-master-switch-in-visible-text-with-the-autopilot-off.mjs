// protects: src/modules/at-work/AtWorkSwitches.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// THE HELD REASON IS ON THE PAGE. Before the cure it was said only in the row's hover title, which a phone and a keyboard never show (measured 2026-12-15). The words are read from the en locale (atWork.autopilot.held), so a rewording stays one string.
// Card c-2706, a regression of c-2705 (which drew the reading and failed rooms and never the master-off look). GET /api/autopilot is answered
// The words are looked for inside the switch group only (a roster card's own title can carry them). master:false with seven routines (heals and optimizations on:null, bug-hunters on:true, bug-fixers on:false); At work is read at 1440x900
// and 390x844 in light and dark. No model call, nothing written (the faked read is a GET).

import fs from "node:fs";
import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkHeld, notRun, where } from "../lib/at_work_held.mjs";
const FILE = "src/modules/at-work/AtWorkSwitches.tsx";
const LOCALE = "/home/lyphe/.claude/claudecodeui_lyphe/src/modules/i18n/locales/en/common.json";

function reads({ rows, leaves, visible, base }, words) {
  const shown = [...document.querySelectorAll("[data-autopilot-switches] *")].filter((e) => e.children.length === 0 && visible(e) && (e.textContent || "").includes(words));
  return { probe: "words", ...base, shown: shown.length, titled: rows.filter((r) => r.getAttribute("title")).length, line: shown[0] ? shown[0].textContent.trim().slice(0, 80) : null };
}

runCase(async () => {
  let words;
  try { words = JSON.parse(fs.readFileSync(LOCALE, "utf8")).atWork.autopilot.held; } catch (e) { return cannotRun("the en locale's atWork.autopilot.held is not readable: " + e.message); }
  if (typeof words !== "string" || !words.trim()) return broken("atWork.autopilot.held is gone from the en locale (src/modules/i18n/locales/en/common.json)");
  const off = await walkHeld(reads, { master: false, arg: words });
  const on = await walkHeld(reads, { master: true, arg: words });
  const offP = off.probes.filter((p) => p.probe === "words"), onP = on.probes.filter((p) => p.probe === "words");
  const why = notRun(off.ran, offP, false) || notRun(on.ran, onP, true);
  if (why) return cannotRun(why);
  const wrong = [];
  for (const p of offP) if (p.shown < 1) wrong.push(where(p) + ": \"" + words + "\" is not visible text on the page with the autopilot off (a title on " + p.titled + " rows only) (" + FILE + ")");
  for (const p of onP) if (p.shown > 0) wrong.push(where(p) + ": the held words show with the autopilot on: \"" + p.line + "\"");
  if (wrong.length) return broken(wrong.join("; "));
  return held("\"" + words + "\" is visible text with the autopilot off and absent with it on, in light and dark at 1440 and 390 wide");
});