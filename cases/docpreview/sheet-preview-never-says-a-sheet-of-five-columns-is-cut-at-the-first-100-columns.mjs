// The Files tab's sheet preview tells the truth about columns on a narrow sheet: a five-column A1:E1500 sheet whose column E
// is filled only at row 1,200 (below the 1,001 rows SheetJS reads), and an A995:B1600 sheet with only column A filled, never
// get a footer saying "the first 100 columns" or that the sheet "runs on to column …" (card c-2683, round 1 of Athena's
// review: the column cut came to be judged against `!ref`'s last column, which SheetJS clips to the rows it read, instead of
// against the sheet's 100-column window, so a narrow sheet was said to be cut at 100 columns).
//
// The view is built from disk and drawn with React 18.3.1's UMD build on a fresh page of the checks browser under a
// made-up origin (lib/sheet_preview.mjs), at 1440x900 and 390x844. The workbooks are made in memory. Nothing is written.
//
// protects: src/modules/document-preview/SheetPreview.tsx
// writes: none

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { REL, REPO, SIZES, drawSheet, missingReact, openPage, sizeName } from "../lib/sheet_preview.mjs";

const FILE = path.join(REPO, REL);
const req = createRequire(path.join(REPO, "package.json"));

function workbook(X, cells, ref) {
  const sheet = { "!ref": ref };
  for (const [at, v] of Object.entries(cells)) sheet[at] = { t: "s", v };
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, sheet, "Data");
  return { kind: "sheet", name: "data.xlsx", base64: Buffer.from(X.write(wb, { type: "buffer", bookType: "xlsx" })).toString("base64") };
}

function fixtures() {
  const five = { E1200: "late" };
  for (let r = 1; r <= 1500; r += 1) five["A" + r] = "a-" + r;
  const two = {};
  for (let r = 995; r <= 1600; r += 1) two["A" + r] = "r-" + r;
  return [
    { label: "an A1:E1500 sheet, E filled only at row 1,200", cells: five, ref: "A1:E1500" },
    { label: "an A995:B1600 sheet, only A filled", cells: two, ref: "A995:B1600" },
  ];
}

const WRONG = [/100 columns/, /runs on to column/];

runCase(async (t) => {
  const gone = missingReact();
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  if (!fs.existsSync(FILE)) return broken(REL + ": the file is gone");
  let X;
  try {
    X = req("xlsx");
  } catch (error) {
    return cannotRun("the repo's xlsx would not load — " + String(error?.message ?? error).split("\n")[0]);
  }
  const page = await openPage(t);
  const parts = [];
  const footers = [];
  for (const fx of fixtures()) {
    const book = workbook(X, fx.cells, fx.ref);
    const seen = new Map();
    for (const size of SIZES) {
      const drawn = await drawSheet(page, FILE, book, size);
      const fails = [];
      if (drawn.fail) fails.push(drawn.fail);
      else {
        const footer = drawn.grid.footer || "";
        if (size === SIZES[0]) footers.push(fx.ref + ": " + footer);
        if (WRONG.some((re) => re.test(footer))) fails.push('footer "' + footer + '" says the sheet is cut at its columns');
        if (drawn.errors.length) fails.push("page error: " + drawn.errors[0]);
      }
      for (const fail of fails) seen.set(fail, [...(seen.get(fail) || []), sizeName(size)]);
    }
    if (seen.size) {
      parts.push(REL + " (" + fx.label + "): " + Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")")).join("; "));
    }
  }
  if (parts.length) return broken(parts.join(" | "));
  return held(REL + " at 1440x900 and 390x844: a 5-column and a 2-column sheet name no column cut (footers: " + footers.join("; ") + ")");
});