// protects: src/modules/file-manager/FilesView.tsx, src/modules/file-manager/FileManager.tsx, src/modules/file-manager/PreviewHeader.tsx, src/modules/file-manager/PreviewPane.tsx
// writes: none
//
// Choosing a file gives its preview most of the screen. With CONTRIBUTING.md selected, the 'File preview' region shows at least 60% of the
// screen's height and begins no lower than 40% down it, at 390x844 and 1440x900. Before the fix the fixed parts above the preview
// took about 470 px of 844: the strip of folders (FilesView.tsx, two rows, 108 px), the tree pane (FileManager.tsx, 210 px), the
// path row with Refresh and Upload, and a header that wrapped (PreviewHeader.tsx). A BROKEN line gives each part's height.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { walkFile, MARKDOWN, placeOf } from "../lib/files_phone_preview.mjs";

const PREFIX = "case-files-preview-";
const ending = (got) => (got.verdict === "cannotRun" ? cannotRun(got.why) : broken(got.why));

const SHOW = 0.6;
const TOP = 0.4;

runCase(async () => {
  const out = mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const got = await walkFile(MARKDOWN, out);
    if (got.verdict) return ending(got);
    const wrong = [];
    for (const [size, r] of Object.entries(got)) {
      const lowest = size === "phone" ? r.vh * TOP : r.vh;
      if (r.region && r.regionSeen >= r.vh * SHOW && r.region.top <= lowest) continue;
      const parts = size === "phone"
        ? "; fixed above it: strip of folders " + (r.strip ? r.strip.h : 0) + " px (FilesView.tsx), tree pane " + (r.treeShown && r.tree ? r.tree.h : 0) + " px (FileManager.tsx), header " + r.headerSpread + " px (PreviewHeader.tsx)"
        : "";
      wrong.push("at " + size + " the preview is not most of the screen — " + placeOf(r) + ", wanted " + Math.round(r.vh * SHOW) + " px showing" + (size === "phone" ? " from at most " + Math.round(lowest) : "") + parts + " (PreviewPane.tsx, FileManager.tsx)");
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("the preview shows " + got.phone.regionSeen + " of 844 px at 390x844 from y=" + got.phone.region.top + ", and " + got.desktop.regionSeen + " of 900 px at 1440x900");
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});
