// The path header of an opened changed-file row (above its diff, beside 'Open in Files') shows the file's name on screen, on a phone and at desktop width (card c-2717).
//
// The panel's two views are built from disk and drawn with React 18.3.1's UMD build and the repo's own Tailwind stylesheet on a
// fresh page of the checks browser under a made-up origin (lib/git_panel_rows.mjs), at 1440x900 and 390x844 (the phone gets
// isMobile). A file name is judged by its text's own box: whole inside every horizontal clip above it and inside the screen.
// Nothing is written.
//
// protects: src/modules/git-panel/changes/ChangesReadOnlyView.tsx
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { REPO, SIZES, draw, fold, missingReact, openPage, prepare, sizeName } from "../lib/git_panel_rows.mjs";
import fs from "node:fs";
import path from "node:path";

import { HEADER } from "../lib/git_panel_rows.mjs";

const STATUS = {
  modified: ["src/modules/skills/hooks/useProviderSkillsList.ts"],
  untracked: ["cases/hooks/a-hook-case-one-long-name.mjs"],
};
const NAMES = ["useProviderSkillsList.ts", "a-hook-case-one-long-name.mjs"];

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  if (!fs.existsSync(path.join(REPO, "src/modules/git-panel/changes/ChangesReadOnlyView.tsx"))) return broken("src/modules/git-panel/changes/ChangesReadOnlyView.tsx: the file is gone");
  const assets = await prepare(t);
  if (assets.fail) return broken(HEADER + ": " + assets.fail);
  const page = await openPage(t);
  const seen = new Map();
  for (const size of SIZES) {
    const lines = [];
    for (const name of NAMES) {
      const open = async (p) => {
        await p.locator("button[aria-expanded]", { hasText: name }).first().click();
        await p.waitForTimeout(300);
      };
      const r = await draw(page, assets, size, { kind: "changes", status: STATUS, diff: "@@ -0,0 +1 @@\n+hello\n" }, [open], [{ scope: "header", names: [{ name, untracked: false }] }]);
      if (r.fail) lines.push(r.fail);
      else for (const p of r.problems) lines.push(p.text);
    }
    for (const line of lines) seen.set(HEADER + ": " + line, [...(seen.get(HEADER + ": " + line) || []), sizeName(size)]);
  }
  if (seen.size) return broken(fold(seen));
  return held("at 1440x900 and 390x844 the opened row's path header shows " + NAMES.join(" and ") + " whole on screen, beside 'Open in Files'");
});
