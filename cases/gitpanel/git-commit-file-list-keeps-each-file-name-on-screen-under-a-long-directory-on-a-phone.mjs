// A commit's Changed Files list in the History tab shows each file's name on screen when its directory is long, on a phone and at desktop width (card c-2717).
//
// The panel's two views are built from disk and drawn with React 18.3.1's UMD build and the repo's own Tailwind stylesheet on a
// fresh page of the checks browser under a made-up origin (lib/git_panel_rows.mjs), at 1440x900 and 390x844 (the phone gets
// isMobile). A file name is judged by its text's own box: whole inside every horizontal clip above it and inside the screen.
// Nothing is written.
//
// protects: src/modules/git-panel/history/CommitHistoryItem.tsx
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { REPO, SIZES, draw, fold, missingReact, openPage, prepare, sizeName } from "../lib/git_panel_rows.mjs";
import fs from "node:fs";
import path from "node:path";

import { COMMIT } from "../lib/git_panel_rows.mjs";

const DIR = "src/modules/git-panel/history/components/deeply/nested/folder/";
const FILES = ["CommitFileRowLabel.tsx", "useCommitFileSummary.ts", "commitFileRowLabel.test.ts"].map((f) => DIR + f);
const DIFF = FILES.map((f) => "diff --git a/" + f + " b/" + f + "\nnew file mode 100644\nindex 0000000..1111111\n--- /dev/null\n+++ b/" + f + "\n@@ -0,0 +1 @@\n+x\n").join("");
const COMMIT_ROW = { hash: "0123456789abcdef0123456789abcdef01234567", message: "Add the commit file rows", author: "A. Writer", date: "2026-12-01T10:00:00Z", refs: [], parents: [] };

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  if (!fs.existsSync(path.join(REPO, "src/modules/git-panel/history/CommitHistoryItem.tsx"))) return broken("src/modules/git-panel/history/CommitHistoryItem.tsx: the file is gone");
  const assets = await prepare(t);
  if (assets.fail) return broken(COMMIT + ": " + assets.fail);
  const page = await openPage(t);
  const names = FILES.map((f) => ({ name: f.split("/").pop(), untracked: false }));
  const seen = new Map();
  for (const size of SIZES) {
    const r = await draw(page, assets, size, { kind: "commit", commit: COMMIT_ROW, diff: DIFF }, [], [{ scope: "commit", names }]);
    const lines = r.fail ? [r.fail] : r.problems.map((p) => p.text);
    for (const line of lines) seen.set(COMMIT + ": " + line, [...(seen.get(COMMIT + ": ") ? [] : []), ...(seen.get(COMMIT + ": " + line) || []), sizeName(size)]);
  }
  if (seen.size) return broken(fold(seen));
  return held("at 1440x900 and 390x844 the Changed Files list shows all " + names.length + " file names whole on screen under a " + DIR.length + "-character directory");
});
