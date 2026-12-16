// AN ATTACHMENT CHIP SHOWS ITS WHOLE FILE NAME (card c-2795, with c-2796): the chip's name was a 200 px one-line ellipsis, unmarked, hiding the tail where near-identical names differ. The cut is not meant, so the name wraps whole.
//
// protects: src/modules/kanban/card-drawer/DrawerAttachments.tsx, src/shared/ui/verve/astrolabe.css
// writes: none
//
// The places are built from disk with the repo's esbuild and drawn on a fresh page of the checks browser (lib/cut_marks_rig.mjs) with the app's real stylesheet,
// at 1440x900 and 390x844, no network, nothing written. Judged by what the page measures: a text any clip cuts counts as cut, a data-cut mark or a title does not make it whole.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { PLACES, SIZES, missingReact, openPage, prepare, read, sizeName } from "../lib/cut_marks_rig.mjs";

const WANT = ["chip"];

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  const assets = await prepare(t);
  if (assets.fail) return broken(WANT.map((p) => PLACES[p]).join("; ") + ": " + assets.fail);
  const page = await openPage(t);
  const found = new Map();
  for (const size of SIZES) {
    const r = await read(page, assets, size, "whole");
    if (r.fail) return broken(WANT.map((p) => PLACES[p]).join("; ") + ": " + r.fail);
    for (const place of WANT) {
      if (!(r.seen[place] > 0)) return cannotRun("the " + place + " place drew no long text at " + sizeName(size) + " — the rig's reading, never a finding");
      for (const c of r.cuts.filter((c) => c.place === place)) {
        const line = PLACES[place] + ": \"" + c.text + "\" is cut" + (c.marked ? " by a clip (a mark does not make it whole)" : " by a clip, its tail unreadable");
        found.set(line, [...(found.get(line) || []), sizeName(size) + " by " + c.by + " px"]);
      }
    }
  }
  if (found.size) return broken([...found].map(([line, at]) => line + " at " + [...new Set(at)].join(", ")).join("; "));
  return held("every attachment chip's name lay whole inside every clip above it, at 1440 and 390 wide");
});
