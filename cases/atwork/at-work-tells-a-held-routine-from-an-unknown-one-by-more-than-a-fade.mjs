// protects: src/modules/at-work/AtWorkSwitches.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// HELD IS TOLD FROM UNKNOWN BY MORE THAN A FADE. Before the cure a held row (opacity-50) and an unknown one (on:null, switch disabled) read alike, held drawn only by the fade (measured 2026-12-15). The held switch must stay pressable.
// Card c-2706, a regression of c-2705 (which drew the reading and failed rooms and never the master-off look). GET /api/autopilot is answered
// master:false with seven routines (heals and optimizations on:null, bug-hunters on:true, bug-fixers on:false); At work is read at 1440x900
// and 390x844 in light and dark. No model call, nothing written (the faked read is a GET).

import fs from "node:fs";
import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkHeld, notRun, where } from "../lib/at_work_held.mjs";
const FILE = "src/modules/at-work/AtWorkSwitches.tsx";

function reads({ leaves, visible, base }) {
  const one = (key) => {
    const row = document.querySelector('[data-autopilot-routine="' + key + '"]');
    if (!row) return null;
    const sw = row.querySelector('[role="switch"], input[type="checkbox"], button');
    return {
      text: leaves(row).filter(visible).map((e) => e.textContent.trim()).join(" | "),
      faded: [row, ...row.querySelectorAll("*")].some((e) => Number(getComputedStyle(e).opacity) < 1),
      disabled: sw ? sw.disabled === true || sw.getAttribute("aria-disabled") === "true" : null,
    };
  };
  return { probe: "unknown", ...base, held: one("bug-hunters"), unknown: one("heals") };
}

runCase(async () => {
  const { ran, probes: all } = await walkHeld(reads, { master: false });
  const probes = all.filter((p) => p.probe === "unknown");
  const why = notRun(ran, probes, false);
  if (why) return cannotRun(why);
  const wrong = [];
  for (const p of probes) {
    if (!p.held || !p.unknown) return cannotRun(where(p) + ": the bug-hunters or heals row is not on the page");
    // Both rows carry the same count and next run; only their names differ, so compare what each says besides its name.
    const rest = (r, k) => r.text.split(" | ").filter((s) => s !== k).join(" | ");
    if (p.held.faded) wrong.push(where(p) + ": the held row is faded by opacity (" + FILE + ")");
    if (p.unknown.faded) wrong.push(where(p) + ": the unknown row is faded by opacity (" + FILE + ")");
    if (rest(p.held, "bug-hunters") === rest(p.unknown, "heals")) wrong.push(where(p) + ": held and unknown say the same visible words (\"" + rest(p.held, "bug-hunters") + "\")");
    if (p.held.disabled === true) wrong.push(where(p) + ": the held row's switch is disabled; it must still take a press");
    if (p.unknown.disabled === false) wrong.push(where(p) + ": the unknown row's switch is not disabled");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("held and unknown rows are unfaded, say different words, the held switch stays pressable and the unknown one is disabled, in light and dark at 1440 and 390 wide");
});