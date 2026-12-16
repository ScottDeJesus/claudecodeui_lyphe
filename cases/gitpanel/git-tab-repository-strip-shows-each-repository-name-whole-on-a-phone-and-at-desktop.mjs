// The git tab's strip of repositories shows every repository's full name, on a phone and at desktop width (card c-2760, a regression of c-2717).
//
// The real GitRepositoriesPanel over the kit's Tabs, with the per-repository GitPanel stubbed, is drawn with the repo's own stylesheet on a
// fresh page at 1440x900 and 390x844 with four repositories (two start alike, one is 19 letters). Each name is judged by its text's own box:
// whole inside every horizontal clip above it and inside the screen, after the check scrolls any sideways scroller of the strip to it (a
// strip that scrolls is allowed; a name cut by a tab's ellipsis is not). The page must not run wider than the screen, and at 1440 the strip
// scrolls nowhere. Nothing is written.
//
// protects: src/modules/git-panel/GitRepositoriesPanel.tsx, src/shared/ui/verve/feedback.css, src/shared/ui/Tabs.tsx
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { NAMES, SIZES, fold, missingReact, openPage, prepare, scan, sizeName, withStrip, PLACE_MOUNT } from "../lib/git_repo_strip.mjs";

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  const assets = await prepare(t);
  if (assets.fail) return broken(PLACE_MOUNT + ": " + assets.fail);
  const page = await openPage(t);
  const seen = new Map();
  const note = (line, size) => seen.set(line, [...(seen.get(line) || []), sizeName(size)]);
  for (const size of SIZES) {
    const r = await withStrip(page, assets, size, async (page) => {
      return scan(page, { names: NAMES, reach: true, flat: size.width >= 768 });
    });
    if (r.fail) note(r.fail, size);
    else for (const line of r.value) note(line, size);
  }
  if (seen.size) return broken(fold(PLACE_MOUNT, seen));
  return held("at 1440x900 and 390x844 all " + NAMES.length + " repository names are whole on the strip (reachable by its own sideways scroll on a phone), the page stays inside the screen and the desktop strip scrolls nowhere");
});
