// A LONG ROW TITLE IN THE BUG LIST AND THE FLEET LIST IS MARKED AS A MEANT CUT (card c-2795, the diagnosis's HoopList and CerberusInstrument places): HoopList's ListRow clamps a title to two lines and a press opens the whole title in the Opening, so the cut is meant and must say so.
//
// protects: src/shared/ui/HoopList.tsx, src/modules/cerberus/CerberusInstrument.tsx
// writes: none
//
// The places are built from disk with the repo's esbuild and drawn on a fresh page of the checks browser (lib/cut_marks_rig.mjs) with the app's real stylesheet,
// at 1440x900 and 390x844, no network, nothing written. Judged by what the page measures: a text a clip cuts (a line clamp, an ellipsis) counts as cut unless it or an ancestor carries data-cut="intended" (web-walk's cutoff rule on a phone; a title does not make it meant).

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { PLACES, SIZES, missingReact, openPage, prepare, read, sizeName } from "../lib/cut_marks_rig.mjs";

const WANT = ["bug","fleet"];

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  const assets = await prepare(t);
  if (assets.fail) return broken(WANT.map((p) => PLACES[p]).join("; ") + ": " + assets.fail);
  const page = await openPage(t);
  const found = new Map();
  for (const size of SIZES) {
    const r = await read(page, assets, size, "marked");
    if (r.fail) return broken(WANT.map((p) => PLACES[p]).join("; ") + ": " + r.fail);
    for (const place of WANT) {
      if (!(r.seen[place] > 0)) return cannotRun("the " + place + " place drew no long text at " + sizeName(size) + " — the rig's reading, never a finding");
      for (const c of r.cuts.filter((c) => c.place === place)) {
        const line = PLACES[place] + ": \"" + c.text + "\" is cut" + (c.marked ? " (marked, yet not whole)" : " with no data-cut=intended");
        found.set(line, [...(found.get(line) || []), sizeName(size) + " by " + c.by + " px"]);
      }
    }
  }
  if (found.size) return broken([...found].map(([line, at]) => line + " at " + [...new Set(at)].join(", ")).join("; "));
  return held("every clamped row title of the bug List and of the fleet list carried data-cut=\"intended\", at 1440 and 390 wide");
});
