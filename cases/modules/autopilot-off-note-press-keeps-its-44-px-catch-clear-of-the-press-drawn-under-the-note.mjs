// The Autopilot off note over the Bugs face, drawn at 390x844 with its real two-routine sentence (the line wraps and the press stands on its last row) and a press directly under it as the screen's head press is → the note's Turn it on at At work press can be hit over at least 44x44 px, and the press under the note keeps its own 44x44.
//
// The note is drawn over a place strip with the master off and both Bugs routines stopped (the sentence wraps at 390, so the press stands on
// the note's last row), with a positioned 44 px press directly under it, as the Bugs head's presses are (card c-2730, review round 1: the
// note's catch ran 7 px past the note into the head row and the tap check read 114x37). At 390 the note's press is hit-tested through its
// centre and must answer over 44 px both ways; the press under it must still answer over 44 px. Nothing is written.
//
// protects: src/modules/project-workspace/AutopilotOffNote.tsx, src/shared/ui/fingerCatch.ts
// writes: none

import { broken, held, runCase } from "../lib/case.mjs";
import { REPO, drawPresses } from "../lib/finger_press_draw.mjs";
import fs from "node:fs";
import path from "node:path";

const REL = "src/modules/project-workspace/AutopilotOffNote.tsx";

runCase(async (t) => {
  if (!fs.existsSync(path.join(REPO, REL))) return broken(REL + ": the file is gone");
  const r = await drawPresses(t, "notebelow");
  if (r.fail) return broken(REL + ": " + r.fail);
  const found = [];
  for (const s of r.sizes) {
    if (s.width >= 768) continue;
    if (s.m.fail) { found.push(REL + " at " + s.width + ": " + s.m.fail); continue; }
    const note = s.m.presses.find((p) => /Turn it on/.test(p.name));
    const under = s.m.presses.find((p) => p.name === "Head press");
    if (!note || !under) { found.push(REL + " at 390: drew " + s.m.presses.map((p) => p.name).join(", ")); continue; }
    if (note.catchW < 43.5 || note.catchH < 43.5) found.push(REL + " at 390: '" + note.name + "' is " + note.w + "x" + note.h + " and can be hit over " + note.catchW + "x" + note.catchH + " px beside a press drawn under the note, under 44x44");
    if (under.catchH < 43.5) found.push("the press under the note can be hit over " + under.catchW + "x" + under.catchH + " px, under 44x44");
  }
  if (found.length) return broken(found.join("; "));
  return held("at 390 the note's press can be hit over 44x44 px with a positioned 44 px press directly under it, and that press keeps its own 44x44");
});
