// protects: src/modules/file-manager/PreviewHeader.tsx
// writes: none
//
// The preview's header is one row on a phone. With CONTRIBUTING.md selected the header carries the 'Preview' label, the view tabs, Edit and
// Download; at 390x844 it wrapped them onto two rows (PREVIEW and the tabs above, Edit and Download below: 100 px from the top of
// the one to the bottom of the other, against 46 at 1440x900). The case reads every one of them and holds when each is drawn and
// they span no more than 56 px, one 44 px button and its slack.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { walkFile, MARKDOWN } from "../lib/files_phone_preview.mjs";

const PREFIX = "case-files-preview-";
const ending = (got) => (got.verdict === "cannotRun" ? cannotRun(got.why) : broken(got.why));

const ONE_ROW = 56;

runCase(async () => {
  const out = mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const got = await walkFile(MARKDOWN, out);
    if (got.verdict) return ending(got);
    const wrong = [];
    for (const [size, r] of Object.entries(got)) {
      const lost = [["Preview label", r.label], ["view tabs", r.tabs > 0], ["Edit", r.edit], ["Download", r.download]].filter(([, shown]) => !shown).map(([name]) => name);
      if (lost.length) wrong.push("at " + size + " the header does not draw " + lost.join(", ") + " (PreviewHeader.tsx)");
      else if (r.headerSpread > ONE_ROW) wrong.push("at " + size + " the header's label, tabs, Edit and Download span " + r.headerSpread + " px, more than one row of " + ONE_ROW + " (PreviewHeader.tsx's flex-wrap)");
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("the header's label, tabs, Edit and Download share one row at 390x844 (" + got.phone.headerSpread + " px) and at 1440x900 (" + got.desktop.headerSpread + " px)");
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});
