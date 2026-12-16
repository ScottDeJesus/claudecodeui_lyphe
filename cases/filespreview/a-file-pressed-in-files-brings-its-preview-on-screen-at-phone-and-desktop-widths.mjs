// protects: src/modules/file-manager/PreviewPane.tsx, src/modules/file-manager/FileManager.tsx
// writes: none
//
// Pressing a file's row in the Files tab puts its preview on screen. The case opens a Markdown file (CONTRIBUTING.md) and a text file
// (walk/samples/notes.txt) of this repo through the Files tab's row press at 1440x900 and 390x844, lets the press settle for 800 ms,
// and reads the 'File preview' region: how much of it the reader can see (its box cut by the screen and by every ancestor that
// clips it). At least 300 px of it must show (or all but 10 px of a preview shorter than that). Measured before the fix: the
// region's top at y=829 of 844, none of it showing. A row press that never scrolls the arranger (PreviewPane.tsx's reveal, gated
// on a target line; FileManager.tsx's paneScrollRef) leaves it there on a phone.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { walkFile, MARKDOWN, TEXT, placeOf } from "../lib/files_phone_preview.mjs";

const PREFIX = "case-files-preview-";
const ending = (got) => (got.verdict === "cannotRun" ? cannotRun(got.why) : broken(got.why));

runCase(async () => {
  const out = mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const late = [];
    for (const file of [MARKDOWN, TEXT]) {
      const got = await walkFile(file, out);
      if (got.verdict) return ending(got);
      for (const [size, r] of Object.entries(got)) {
        const need = Math.min(300, r.region ? r.region.h - 10 : 300);
        if (!r.region || r.regionSeen < need) late.push(path.basename(file) + " at " + size + ": " + placeOf(r) + ", wanted " + need);
      }
    }
    if (late.length) return broken("a pressed file's preview is not on screen (PreviewPane.tsx's reveal, FileManager.tsx's paneScrollRef): " + late.join("; "));
    return held("the preview of CONTRIBUTING.md and notes.txt showed at least 300 px (or all but 10 px of it) once the press settled, at 1440x900 and 390x844");
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});
