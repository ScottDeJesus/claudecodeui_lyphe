// The Files tab's sheet preview reaches the data of a sheet whose used range starts INSIDE the grid's window (A..CV, rows
// 1..1,000) but runs past its edge: a CU1:DZ2 sheet (98 columns of blanks before it under c-2683's cure, then two
// columns of data, the other 30 out of reach) and an A995:B1600 sheet (994 blank rows, then six rows of data, the other 600
// out of reach) each show every filled cell under its own column letter and row number, none drawn anywhere else (card
// c-2683, round 1 of Athena's review: the window anchored at the data only when the data starts AT or past CV / row 1,000).
// A B3:C5 sheet keeps c-2619's from-A1 drawing (its own case says so).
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

function letter(index) {
  let s = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function workbook(X, cells, ref) {
  const sheet = { "!ref": ref };
  for (const [at, v] of Object.entries(cells)) sheet[at] = { t: "s", v };
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, sheet, "Data");
  return { kind: "sheet", name: "data.xlsx", base64: Buffer.from(X.write(wb, { type: "buffer", bookType: "xlsx" })).toString("base64") };
}

function fixtures() {
  const wide = {};
  for (let c = 98; c <= 129; c += 1) for (const r of [1, 2]) wide[letter(c) + r] = "c-" + letter(c) + r;
  const deep = {};
  for (let r = 995; r <= 1600; r += 1) deep["A" + r] = "r-" + r;
  return [
    { label: "a CU1:DZ2 sheet", cells: wide, ref: "CU1:DZ2" },
    { label: "an A995:B1600 sheet", cells: deep, ref: "A995:B1600" },
  ];
}

function drawnCells(grid) {
  const out = new Map();
  for (const row of grid.rows) {
    const num = String(row.num).replace(/\D/g, "");
    row.cells.forEach((text, i) => {
      if (text) out.set(text, (grid.letters[i] || "?") + num);
    });
  }
  return out;
}

function judge(drawn, fx) {
  if (drawn.fail) return [drawn.fail];
  const fails = [];
  const seen = drawnCells(drawn.grid);
  const missing = [];
  for (const [want, text] of Object.entries(fx.cells)) {
    const at = seen.get(text);
    if (!at) missing.push(want);
    else if (at !== want) fails.push('"' + text + '" drawn at ' + at + ", want " + want);
  }
  if (missing.length) fails.push(missing.length + " of " + Object.keys(fx.cells).length + " filled cells not drawn (first " + missing[0] + ", last " + missing[missing.length - 1] + ")");
  const known = new Set(Object.values(fx.cells));
  for (const [text, at] of seen) if (!known.has(text)) fails.push('"' + text + '" drawn at ' + at + " but is not a cell of the sheet");
  if (drawn.grid.rows.length > 1000) fails.push(drawn.grid.rows.length + " rows drawn, over the 1,000 the grid allows");
  if (drawn.grid.letters.length > 100) fails.push(drawn.grid.letters.length + " columns drawn, over the 100 the grid allows");
  if (drawn.errors.length) fails.push("page error: " + drawn.errors[0]);
  return fails;
}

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
      if (drawn.grid && size === SIZES[0]) footers.push(fx.ref + ": " + drawn.grid.footer);
      for (const fail of judge(drawn, fx)) seen.set(fail, [...(seen.get(fail) || []), sizeName(size)]);
    }
    if (seen.size) {
      const list = Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")"));
      parts.push(REL + " (" + fx.label + "): " + list.slice(0, 3).join("; ") + (list.length > 3 ? "; +" + (list.length - 3) + " more" : ""));
    }
  }
  if (parts.length) return broken(parts.join(" | ") + " (footers: " + footers.join("; ") + ")");
  return held(REL + " at 1440x900 and 390x844: CU1:DZ2 and A995:B1600 draw every filled cell at its own address and nothing else (footers: " + footers.join("; ") + ")");
});