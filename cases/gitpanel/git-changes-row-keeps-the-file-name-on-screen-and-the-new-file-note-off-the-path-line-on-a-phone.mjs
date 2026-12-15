// The changed-file list of the git tab shows every file's name on screen, on a phone and at desktop width, and a new file's note does not take the path's line (card c-2717).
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

import { ROW } from "../lib/git_panel_rows.mjs";

const STATUS = {
  modified: ["src/modules/mcp/hooks/useMcpServers.ts", "src/modules/skills/hooks/useProviderSkillsList.ts"],
  untracked: [
    "cases/hooks/a-hook-case-one-long-name.mjs",
    "cases/hooks/a-hook-case-two-long-name.mjs",
    "cases/lib/api_tab_checks_helper_x.mjs",
    "cases/shell/a-frame-case-long-name.mjs",
    "src/modules/git-panel/changes/notes/",
  ],
};
const base = (p) => p.split("/").filter(Boolean).pop();
const NAMES = [
  ...STATUS.modified.map((p) => ({ name: base(p), untracked: false })),
  ...STATUS.untracked.filter((p) => !p.endsWith("/")).map((p) => ({ name: base(p), untracked: true })),
];

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  for (const rel of ["src/modules/git-panel/changes/ChangesReadOnlyView.tsx"]) if (!fs.existsSync(path.join(REPO, rel))) return broken(rel + ": the file is gone");
  const assets = await prepare(t);
  if (assets.fail) return broken(ROW + ": " + assets.fail);
  const page = await openPage(t);
  const seen = new Map();
  for (const size of SIZES) {
    const r = await draw(page, assets, size, { kind: "changes", status: STATUS, diff: "@@ -0,0 +1 @@\n+hello\n" }, [], [{ scope: "row", names: NAMES }]);
    const lines = r.fail ? [r.fail] : r.problems.map((p) => p.text);
    for (const line of lines) seen.set(ROW + ": " + line, [...(seen.get(ROW + ": " + line) || []), sizeName(size)]);
  }
  if (seen.size) return broken(fold(seen));
  return held("at 1440x900 and 390x844 all " + NAMES.length + " file names are whole on screen in their rows, nothing in a row is clipped at 1440, and at 390 no 'never committed' note shares a line with its path while each new file keeps its '?' badge");
});
