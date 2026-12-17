// THE BUGS FOOT AND THE R&D FOOT KEEP EVERY FACE WHOLE AND THE NEW BUG PLUS CLEAR (card c-2817): on a phone the Bugs foot's strip (Board, Dashboard 4, Proposed features 12) is wider than its room and the New bug plus is drawn over the last 24 px of it, hiding part of the Proposed features count; the strip gives way and the plus stays.
//
// protects: src/modules/kanban/BugFoot.tsx, src/modules/rnd/RndFoot.tsx
// writes: none
//
// Both feet are built from disk with the repo's esbuild and drawn on a fresh page of the checks browser (lib/foot_width_rig.mjs) with the app's real stylesheet and the
// real English words, at 1440x900 (a mouse) and 390x844 (a finger), no network, nothing written. Judged by what the page measures: the plus's box meets no face's or count's
// visible box; every face and count is drawn whole, or sits in a clipper that scrolls sideways so it can be reached; the plus is on screen; the page is no wider than the screen.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { PLACES, drawFeet } from "../lib/foot_width_rig.mjs";

runCase(async (t) => {
  const r = await drawFeet(t);
  if (r.fail) return broken("src/modules/kanban/BugFoot.tsx, src/modules/rnd/RndFoot.tsx: " + r.fail);
  const found = new Map();
  const note = (place, what, size) => { const line = PLACES[place] + ": " + what; found.set(line, [...new Set([...(found.get(line) || []), size + " wide"])]); };
  for (const s of r.sizes) {
    const m = s.m;
    if (m.docW > m.vw + 1) for (const p of Object.keys(m.feet)) note(p, "the page is " + m.docW + " px wide on a " + m.vw + " px screen", s.width);
    for (const [place, f] of Object.entries(m.feet)) {
      if (f.nTabs !== 3) return cannotRun("the " + place + " foot drew " + f.nTabs + " faces, not 3 — the rig's reading, never a finding");
      if (place === "bug" && !f.button) return cannotRun("the Bugs foot drew no New bug plus — the rig's reading, never a finding");
      for (const o of f.overlaps) note(place, "New bug sits in front of \"" + o.text + "\", hiding " + o.w + "x" + o.h + " px of it", s.width);
      if (f.button?.off) note(place, "the New bug plus is drawn off the screen", s.width);
      for (const c of [...f.tabs, ...f.counts]) {
        if ((c.cut || c.offscreen) && !c.scrolls) note(place, "\"" + c.text + "\" is " + (c.cut ? "cut" : "drawn past the screen") + " and nothing scrolls to it", s.width);
      }
    }
  }
  if (found.size) return broken([...found].map(([line, at]) => line + " at " + at.join(", ")).join("; "));
  return held("the Bugs foot (board and Dashboard faces) and the R&D foot drew every face and count whole or scrollable, with the New bug plus clear of them, at 1440 and 390 wide");
});
