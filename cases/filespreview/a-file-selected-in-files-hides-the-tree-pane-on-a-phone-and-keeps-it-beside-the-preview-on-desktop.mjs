// protects: src/modules/file-manager/FileManager.tsx
// writes: none
//
// With a file selected, a phone gives the room to the preview: the 'Project files' tree pane (210 px tall at 390x844, listing the same
// folder as the listing under it) is not drawn. The desktop keeps it: drawn at its width on the left with the preview to its right.
// The case opens CONTRIBUTING.md through the Files tab's row press at both sizes and reads the two panes' boxes after 800 ms.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { walkFile, MARKDOWN } from "../lib/files_phone_preview.mjs";

const PREFIX = "case-files-preview-";
const ending = (got) => (got.verdict === "cannotRun" ? cannotRun(got.why) : broken(got.why));

runCase(async () => {
  const out = mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const got = await walkFile(MARKDOWN, out);
    if (got.verdict) return ending(got);
    const { phone, desktop } = got;
    const wrong = [];
    if (phone.treeShown) wrong.push("at 390x844 the 'Project files' tree pane is still drawn, " + (phone.tree ? phone.tree.h : 0) + " px tall, over a selected file (FileManager.tsx hides it only for editing)");
    const t = desktop.tree;
    if (!desktop.treeShown || !t || t.w < 300) wrong.push("at 1440x900 the tree pane is " + (desktop.treeShown && t ? "only " + t.w + " px wide" : "not drawn"));
    else if (!desktop.region || desktop.region.left < t.right - 2) wrong.push("at 1440x900 the preview (left " + (desktop.region ? desktop.region.left : "none") + ") is not to the right of the tree pane (right " + t.right + ")");
    if (wrong.length) return broken(wrong.join("; "));
    return held("the tree pane is gone at 390x844 over a selected file, and at 1440x900 it is " + t.w + " px wide with the preview to its right");
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});
