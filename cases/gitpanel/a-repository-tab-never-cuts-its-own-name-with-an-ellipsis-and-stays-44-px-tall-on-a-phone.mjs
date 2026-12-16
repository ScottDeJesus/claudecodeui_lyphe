// A repository tab on the git tab's strip never cuts its own name with an ellipsis, keeps the full name as its title, and stands 44 px tall on a phone (card c-2760).
//
// The real strip is drawn as in the case beside it, and each tab button is judged against its OWN box only: the whole name lies inside the tab
// (no ellipsis, no clip, no spill), the tab's title and accessible name are the full name, and at 390 wide the tab is at least 44 px tall.
// How the strip then gets every name on screen (a scroll, a wrap) is not this case's business. Nothing is written.
//
// protects: src/shared/ui/verve/feedback.css, src/modules/git-panel/GitRepositoriesPanel.tsx, src/shared/ui/Tabs.tsx
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { NAMES, SIZES, fold, missingReact, openPage, prepare, scan, sizeName, withStrip, PLACE_CSS } from "../lib/git_repo_strip.mjs";

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  const assets = await prepare(t);
  if (assets.fail) return broken(PLACE_CSS + ": " + assets.fail);
  const page = await openPage(t);
  const seen = new Map();
  const note = (line, size) => seen.set(line, [...(seen.get(line) || []), sizeName(size)]);
  for (const size of SIZES) {
    const r = await withStrip(page, assets, size, async (page) => {
      return scan(page, { names: NAMES, own: true });
    });
    if (r.fail) note(r.fail, size);
    else for (const line of r.value) note(line, size);
  }
  if (seen.size) return broken(fold(PLACE_CSS, seen));
  return held("at 1440x900 and 390x844 no repository tab cuts or spills its own name, each titles itself with the full name, and each stands 44 px tall on the phone");
});
