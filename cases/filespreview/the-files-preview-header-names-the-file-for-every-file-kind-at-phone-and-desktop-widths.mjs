// protects: src/modules/file-manager/PreviewHeader.tsx, src/modules/file-manager/PreviewPane.tsx
// writes: none
//
// The preview header named only the pane ('Preview'), the view tabs, Edit and Download. The text and image views print their own file name
// below it; the PDF and sheet views print none, so no place on a phone said which file was open. The case opens a text, an image, a PDF and
// a sheet file and holds when the header row itself carries each file's name at both widths.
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
      for (const name of NAMES) {
        const h = r.files[name].header;
        if (!h) wrong.push("at " + SIZE[size] + " the preview of " + name + " has no header row with a Download button (PreviewHeader.tsx)");
        else if (!h.named) wrong.push("at " + SIZE[size] + " the preview header of " + name + " does not name the file (PreviewHeader.tsx takes selectedPath and prints no name; PreviewPane.tsx hands it over)");
      }
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("the preview header names " + NAMES.join(", ") + " at 390x844 and 1440x900");
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});
