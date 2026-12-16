// The strip's keys choose the right repository tab and leave its whole name and its underline in view (card c-2760).
//
// The real strip is drawn as in the case beside it, the chosen tab is focused, and End, Home and ArrowRight are pressed in turn. After each key
// exactly one tab is chosen and it is the expected one, one tab holds the Tab stop, its full name lies whole inside every clip above it and
// inside the screen WITHOUT the check scrolling anything (the browser's own focus scroll is what brings it into view), and the underline sits
// under the chosen tab within 2 px. Nothing is written.
//
// protects: src/shared/ui/Tabs.tsx, src/shared/ui/verve/feedback.css, src/modules/git-panel/GitRepositoriesPanel.tsx
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { NAMES, SIZES, fold, missingReact, openPage, prepare, scan, sizeName, withStrip, PLACE_TABS } from "../lib/git_repo_strip.mjs";

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  const assets = await prepare(t);
  if (assets.fail) return broken(PLACE_TABS + ": " + assets.fail);
  const page = await openPage(t);
  const seen = new Map();
  const note = (line, size) => seen.set(line, [...(seen.get(line) || []), sizeName(size)]);
  for (const size of SIZES) {
    const r = await withStrip(page, assets, size, async (page) => {
      const found = [];
      const last = NAMES[NAMES.length - 1];
      await page.focus('[role="tablist"][aria-label="Repositories"] [role="tab"][aria-selected="true"]');
      for (const [key, expect] of [["End", last], ["Home", NAMES[0]], ["ArrowRight", NAMES[1]]]) {
        await page.keyboard.press(key);
        await page.waitForTimeout(400);
        for (const line of await scan(page, { names: [expect], selected: expect, indicator: true })) found.push("after " + key + ", " + line);
      }
      return found;
    });
    if (r.fail) note(r.fail, size);
    else for (const line of r.value) note(line, size);
  }
  if (seen.size) return broken(fold(PLACE_TABS, seen));
  return held("at 1440x900 and 390x844 End, Home and ArrowRight each choose the expected repository tab, its whole name stands inside the screen and every clip, and the underline sits under it");
});
