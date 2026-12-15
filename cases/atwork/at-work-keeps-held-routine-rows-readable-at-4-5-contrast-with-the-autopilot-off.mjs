// protects: src/modules/at-work/AtWorkSwitches.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// HELD ROUTINE ROWS KEEP READABLE TEXT. Before the cure a held row was faded with opacity-50: names measured 3.29:1 and the running/next line 2.12:1 (2026-12-15), where 4.5:1 is needed.
// Card c-2706, a regression of c-2705 (which drew the reading and failed rooms and never the master-off look). GET /api/autopilot is answered
// master:false with seven routines (heals and optimizations on:null, bug-hunters on:true, bug-fixers on:false); At work is read at 1440x900
// and 390x844 in light and dark. No model call, nothing written (the faked read is a GET).

import fs from "node:fs";
import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkHeld, notRun, where } from "../lib/at_work_held.mjs";
const FILE = "src/modules/at-work/AtWorkSwitches.tsx";

function reads({ rows, leaves, visible, contrastOf, base }) {
  const texts = rows.map((row) => ({ key: row.getAttribute("data-autopilot-routine"), leaves: leaves(row).filter(visible).map((e) => ({ text: e.textContent.trim().slice(0, 40), ratio: contrastOf(e) })) }));
  return { probe: "contrast", ...base, texts };
}

runCase(async () => {
  const { ran, probes: all } = await walkHeld(reads, { master: false });
  const probes = all.filter((p) => p.probe === "contrast");
  const why = notRun(ran, probes, false);
  if (why) return cannotRun(why);
  const wrong = [];
  for (const p of probes) {
    for (const r of p.texts) {
      if (r.leaves.length === 0) wrong.push(where(p) + ": row " + r.key + " draws no text");
      for (const l of r.leaves) if (l.ratio < 4.5) wrong.push(where(p) + ": row " + r.key + " \"" + l.text + "\" reads " + l.ratio + ":1, needs 4.5:1 (" + FILE + ": RoutineRow's held look)");
    }
  }
  if (wrong.length) return broken(wrong.length + " texts under 4.5:1: " + wrong.slice(0, 6).join("; "));
  return held("every routine row's name and running/next line read at 4.5:1 or better with the autopilot off, in light and dark at 1440 and 390 wide");
});