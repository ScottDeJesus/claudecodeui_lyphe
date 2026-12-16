// A press in a Banner, and the Git card's own Read the conversation and Dismiss, can be hit over 44 px under a finger, and a bare size sm Button stays 36 px tall at desktop (card c-2729).
//
// The Banner kit, the Git tab's refused-press strip and delegation card, the lane trouble, the photo trouble of the 360° sphere and the
// companion's failed read are built from disk and drawn with React 18.3.1's UMD build and the repo's own Tailwind stylesheet on a fresh
// page of the checks browser under a made-up origin (lib/banner_press.mjs), at 1440x900 and 390x844 (the phone is a touch screen).
// A press's catch is read by hit-testing: the run of points through its centre where the press answers elementFromPoint, so a catch drawn
// by a pseudo-element counts and a 36 px box with nothing round it does not. At 390 every judged press must be hit over at least 44 px
// both ways; at 1440 a bare size sm Button is 36 px tall (the global size is not changed for a finger's sake). Nothing is written.
//
// protects: src/shared/ui/Banner.tsx, src/shared/ui/verve/feedback.css, src/shared/ui/buttonVariants.ts, src/modules/git-panel/StartRefusalBanner.tsx, src/modules/git-panel/GitDelegationCard.tsx, src/modules/affected-areas/LaneTrouble.tsx, src/modules/affected-areas/PanoSphere.tsx, src/modules/companion/CompanionPanel.tsx
// writes: none

import { broken, held, runCase } from "../lib/case.mjs";
import { REPO, SCENARIOS, drawAll } from "../lib/banner_press.mjs";
import fs from "node:fs";
import path from "node:path";

const FLOOR = 43.5;
const SM_HEIGHT = 36;
const FILES = ["src/shared/ui/Banner.tsx", "src/shared/ui/verve/feedback.css", "src/shared/ui/buttonVariants.ts", "src/modules/git-panel/StartRefusalBanner.tsx", "src/modules/git-panel/GitDelegationCard.tsx", "src/modules/affected-areas/LaneTrouble.tsx", "src/modules/affected-areas/PanoSphere.tsx", "src/modules/companion/CompanionPanel.tsx"];

runCase(async (t) => {
  for (const rel of FILES) if (!fs.existsSync(path.join(REPO, rel))) return broken(rel + ": the file is gone");
  const r = await drawAll(t);
  if (r.fail) return broken(r.fail);
  const found = [];
  let judged = 0;
  for (const size of r.sizes) {
    const phone = size.width < 768;
    for (const s of size.scns) {
      const m = s.m;
      if (m.fail) { found.push(s.short + " " + size.width + ": " + m.fail); continue; }
      if (!m.presses.length) { found.push(s.short + " " + size.width + ": no press drawn"); continue; }
      if (phone && s.id !== "bare") {
        judged += m.presses.length;
        const short = m.presses.filter((p) => p.catchH < FLOOR || p.catchW < FLOOR);
        for (const p of short) console.error(s.file + " at 390: '" + p.name + "' is " + p.w + "x" + p.h + " and can be hit over " + p.catchW + "x" + p.catchH + " px, under 44");
        if (short.length) found.push(s.short + ": " + short.length + " press" + (short.length > 1 ? "es" : "") + " hit over " + Math.min(...short.map((p) => Math.min(p.catchW, p.catchH))) + " px");
      }
      if (!phone && s.id === "bare") for (const p of m.presses) if (p.h !== SM_HEIGHT) found.push(s.short + " 1440: sm is " + p.h + " px, not " + SM_HEIGHT);
    }
  }
  if (found.length) return broken(found.join("; "));
  return held("at 390 all " + judged + " presses of " + SCENARIOS.filter((s) => s.id !== "bare").length + " banner and card places can be hit over 44x44 px, and at 1440 a bare size sm Button is " + SM_HEIGHT + " px tall");
});