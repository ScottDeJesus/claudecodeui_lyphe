// protects: src/modules/file-manager/PreviewHeader.tsx, src/modules/file-manager/PreviewPane.tsx
// writes: none
//
// With the name in the header (the card's cure), a 25-character name must not cost the row its place: the name is whole, no part of the
// header (its name, Edit, Download) runs past the screen, and the row does not scroll sideways. The case opens sheet-past-column-cv.xlsx and
// holds when all of that is so at both widths.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { walkNames, NAMES, LONG, cutOf } from "../lib/files_names.mjs";

const PREFIX = "case-files-preview-";
const ending = (got) => (got.verdict === "cannotRun" ? cannotRun(got.why) : broken(got.why));
const SIZE = { phone: "390x844", desktop: "1440x900" };

runCase(async () => {
  const out = mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const got = await walkNames(out);
    if (got.verdict) return ending(got);
    const wrong = [];
    for (const [size, r] of Object.entries(got)) {
      const h = r.files[LONG].header;
      if (!h) { wrong.push("at " + SIZE[size] + " the preview of " + LONG + " has no header row with a Download button (PreviewHeader.tsx)"); continue; }
      if (!h.named) { wrong.push("at " + SIZE[size] + " the preview header does not name " + LONG + ", so there is no name to read whole (PreviewHeader.tsx, PreviewPane.tsx)"); continue; }
      const why = cutOf(h.name);
      if (why) wrong.push("at " + SIZE[size] + " the header's name of " + LONG + ": " + why + " (PreviewHeader.tsx)");
      const vw = r.vw;
      if (!h.download || h.download.right > vw + 1) wrong.push("at " + SIZE[size] + " the header's Download button is off the screen (PreviewHeader.tsx)");
      if (h.edit && h.edit.right > vw + 1) wrong.push("at " + SIZE[size] + " the header's Edit button is off the screen (PreviewHeader.tsx)");
      if (h.sideScroll) wrong.push("at " + SIZE[size] + " the header scrolls sideways (PreviewHeader.tsx)");
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("the header shows " + LONG + " whole with Download on screen at 390x844 and 1440x900");
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});
