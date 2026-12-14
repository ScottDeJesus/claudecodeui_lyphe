// The Files tab's sheet preview draws a workbook whose used range starts at B3 under the sheet's own addresses: its
// first cell ("name") under column B in row 3, "qty" at C3, "bolt" at B4 and its last cell ("9") at C5 — never relabelled
// as if the range began at A1 (card c-2619). The dead build scaffold .verify/cfep/scaffold-3/SheetPreview.tsx, which
// carried the same A1-blind pattern, is gone or no longer carries it.
//
// The view is built from disk and drawn with React 18.3.1's UMD build on a fresh page of the checks browser under a
// made-up origin (lib/sheet_preview.mjs), at 1440x900 and 390x844. Nothing is written.
//
// protects: src/modules/document-preview/SheetPreview.tsx, .verify/cfep/scaffold-3/SheetPreview.tsx
// writes: none

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { REL, REPO, SCAFFOLD_REL, SIZES, addressOf, drawSheet, missingReact, openPage, sizeName, workbookFromB3 } from "../lib/sheet_preview.mjs";

const FILE = path.join(REPO, REL);
const SCAFFOLD = path.join(REPO, SCAFFOLD_REL);
const WANT = [["name", "B3"], ["qty", "C3"], ["bolt", "B4"], ["9", "C5"]];

function judge(drawn) {
  if (drawn.fail) return [drawn.fail];
  const fails = [];
  for (const [text, want] of WANT) {
    const at = addressOf(drawn.grid, text);
    if (at !== want) fails.push('"' + text + '" drawn at ' + (at || "nowhere") + ", want " + want);
  }
  if (drawn.errors.length) fails.push("page error: " + drawn.errors[0]);
  return fails;
}

function scaffoldFails() {
  if (!fs.existsSync(SCAFFOLD)) return null;
  const text = fs.readFileSync(SCAFFOLD, "utf8");
  if (/\(rowIndex \+ 1\)/.test(text) && !/range\s*:/.test(text)) {
    return SCAFFOLD_REL + ": still numbers rows (rowIndex + 1) and letters columns from A over a sheet_to_json read with no range";
  }
  return null;
}

runCase(async (t) => {
  const gone = missingReact();
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  const parts = [];
  let footer = null;
  if (!fs.existsSync(FILE)) {
    parts.push(REL + ": the file is gone");
  } else {
    const page = await openPage(t);
    const fixture = workbookFromB3();
    const seen = new Map();
    for (const size of SIZES) {
      const drawn = await drawSheet(page, FILE, fixture, size);
      if (drawn.grid) footer = drawn.grid.footer;
      for (const fail of judge(drawn)) seen.set(fail, [...(seen.get(fail) || []), sizeName(size)]);
    }
    if (seen.size) {
      parts.push(REL + " (a B3:C5 sheet): " + Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")")).join("; "));
    }
  }
  const scaffold = scaffoldFails();
  if (scaffold) parts.push(scaffold);
  if (parts.length) return broken(parts.join(" | "));
  return held(
    REL + " at 1440x900 and 390x844: a B3:C5 sheet draws name at B3, qty at C3, bolt at B4, 9 at C5 (footer: " + footer + "); " +
      SCAFFOLD_REL + " is " + (fs.existsSync(SCAFFOLD) ? "free of the A1-blind pattern" : "gone"),
  );
});