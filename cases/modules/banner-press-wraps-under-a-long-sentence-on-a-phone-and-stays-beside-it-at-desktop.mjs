// A Banner that carries a long sentence and an action press keeps the sentence wide on a phone and on one row at desktop (card c-2729).
//
// The Banner kit, the Git tab's refused-press strip (StartRefusalBanner, and the idle card that draws it), the lane trouble, the photo
// trouble of the 360° sphere and the companion's failed read are built from disk and drawn with React 18.3.1's UMD build and the repo's
// own Tailwind stylesheet on a fresh page of the checks browser under a made-up origin (lib/banner_press.mjs), at 1440x900 and 390x844
// (the phone is a touch screen). The sentence is the house's own 157-character refusal. At 390 the sentence must keep at least 60% of the
// strip's inner width (it was 93 px of 296, in 15 lines, beside a 175 px press); at 1440 a wide strip stays one row, under 80 px tall.
// Nothing is written.
//
// protects: src/shared/ui/Banner.tsx, src/shared/ui/verve/feedback.css, src/modules/git-panel/StartRefusalBanner.tsx, src/modules/git-panel/GitDelegationCard.tsx, src/modules/affected-areas/LaneTrouble.tsx, src/modules/affected-areas/PanoSphere.tsx, src/modules/companion/CompanionPanel.tsx
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { REPO, SCENARIOS, drawAll } from "../lib/banner_press.mjs";
import fs from "node:fs";
import path from "node:path";

const SHARE = 0.6;
const WIDE_STRIP_MAX_H = 80;
const FILES = ["src/shared/ui/Banner.tsx", "src/shared/ui/verve/feedback.css", "src/modules/git-panel/StartRefusalBanner.tsx", "src/modules/git-panel/GitDelegationCard.tsx", "src/modules/affected-areas/LaneTrouble.tsx", "src/modules/affected-areas/PanoSphere.tsx", "src/modules/companion/CompanionPanel.tsx"];

runCase(async (t) => {
  for (const rel of FILES) if (!fs.existsSync(path.join(REPO, rel))) return broken(rel + ": the file is gone");
  const r = await drawAll(t);
  if (r.fail) return broken(r.fail);
  const found = [];
  for (const size of r.sizes) {
    for (const s of size.scns.filter((x) => x.layout)) {
      const m = s.m;
      if (m.fail) { found.push(s.short + " " + size.width + ": " + m.fail); continue; }
      const press = m.presses[0];
      const note = press ? " (press " + press.w + "x" + press.h + (press.below ? ", under the sentence" : ", beside the sentence") + ")" : "";
      if (size.width < 768 && m.sentenceW < SHARE * m.innerW) { found.push(s.short + " 390: sentence " + m.sentenceW + " of " + m.innerW + " px, " + m.lines + " lines"); console.error(s.file + " at 390: the sentence is " + m.sentenceW + " px wide of the strip's " + m.innerW + " px, in " + m.lines + " lines, the strip " + m.stripH + " px tall" + note); }
      if (size.width >= 768 && s.wide && m.stripH > WIDE_STRIP_MAX_H) found.push(s.short + " 1440: strip " + m.stripH + " px tall");
    }
  }
  if (found.length) return broken(found.join("; "));
  return held("at 390 every strip's sentence keeps at least 60% of its inner width, and at 1440 the " + SCENARIOS.filter((s) => s.layout && s.wide).length + " wide strips stay one row under " + WIDE_STRIP_MAX_H + " px");
});