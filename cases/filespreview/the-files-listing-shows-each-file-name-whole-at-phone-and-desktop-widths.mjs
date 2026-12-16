// protects: src/modules/file-manager/DirectoryListing.tsx
// writes: none
//
// The Files listing ('Folder contents') gave the file name what the fixed Size and Changed cells left of a 390 px row: about 14 characters, an
// ellipsis after them, and the whole name only in a title a finger cannot reach (sheet-past-column-cv.xlsx read 'sheet-past-co…'). The case
// opens the four samples of walk/samples, reads each listing row's name element and holds when every name is whole at both widths.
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
        const why = cutOf(r.files[name].listing);
        if (why) wrong.push("at " + SIZE[size] + " the listing row of " + name + ": " + why + " (DirectoryListing.tsx's name cell beside SIZE_CELL and CHANGED_CELL)");
      }
    }
    if (wrong.length) return broken([...new Set(wrong)].join("; "));
    return held("every listing row names its file whole at 390x844 and 1440x900, " + LONG + " included");
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});
