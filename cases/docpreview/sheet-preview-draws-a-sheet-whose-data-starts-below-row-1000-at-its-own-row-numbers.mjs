// The Files tab's sheet preview draws a workbook whose used range starts below row 1,000 at the sheet's own addresses: an
// A1500:B1501 sheet, an A1001:B1002 sheet (the first row past the grid's window), a CZ1500:DA1501 sheet (far down and far
// right at once) and an A1500:A2600 sheet (far down and longer than the window) each show their filled cells under their
// own column letter and row number, no filled cell drawn anywhere else, and a footer that names the first row drawn
// (card c-2683, the row-axis twin of the column window pinned to A1:CV: the read stopped at row 1,001, so the grid drew
// blank rows with the data out of reach). A sheet starting at A1 that runs past row 1,000 (A1:B1500) keeps its from-A1
// drawing: its "id" stays at A1 and its footer reports the cut.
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

/** A one-sheet workbook from { address: text } and its !ref, as the lib's fixtures are shaped. */
function workbook(X, name, cells, ref) {
  const sheet = { "!ref": ref };
  for (const [at, v] of Object.entries(cells)) sheet[at] = { t: "s", v };
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, sheet, name);
  return { kind: "sheet", name: name.toLowerCase() + ".xlsx", base64: Buffer.from(X.write(wb, { type: "buffer", bookType: "xlsx" })).toString("base64") };
}

/** `cells` are what the grid must draw, `extra` what the sheet also holds past the grid's 1,000 rows. */
function fixtures() {
  const drawn = {};
  const past = {};
  for (let row = 1500; row <= 2600; row += 1) (row < 2500 ? drawn : past)["A" + row] = "r-" + row;
  return [
    { label: "an A1500:B1501 sheet", cells: { A1500: "deep", B1500: "down", A1501: "y1", B1501: "y2" }, ref: "A1500:B1501", firstRow: "1,500" },
    { label: "an A1001:B1002 sheet", cells: { A1001: "edge", B1001: "row", A1002: "z1", B1002: "z2" }, ref: "A1001:B1002", firstRow: "1,001" },
    { label: "a CZ1500:DA1501 sheet", cells: { CZ1500: "both", DA1500: "ways", CZ1501: "w1", DA1501: "w2" }, ref: "CZ1500:DA1501", firstRow: "1,500" },
    { label: "an A1500:A2600 sheet", cells: drawn, extra: past, ref: "A1500:A2600", firstRow: "1,500", says: "of 2,600" },
    { label: "an A1:B1500 sheet", cells: { A1: "id", A1000: "last" }, extra: { B1500: "cut" }, ref: "A1:B1500", says: "first 1,000 of 1,500 rows" },
  ];
}

/** Every non-empty drawn cell as text -> address ("B1500"): a row header reads "1,500", an address has no comma. */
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
  const footer = drawn.grid.footer || "";
  for (const [want, text] of Object.entries(fx.cells)) {
    const at = seen.get(text);
    if (at !== want) fails.push('"' + text + '" drawn at ' + (at || "nowhere") + ", want " + want);
  }
  const known = new Set(Object.values(fx.cells));
  for (const [text, at] of seen) if (!known.has(text)) fails.push('"' + text + '" drawn at ' + at + " but is not a cell the grid should show there");
  if (drawn.grid.rows.length > 1000) fails.push(drawn.grid.rows.length + " rows drawn, over the 1,000 the grid allows");
  if (fx.firstRow && !footer.includes(fx.firstRow)) fails.push('footer "' + footer + '" does not name row ' + fx.firstRow + ", the first row drawn");
  if (fx.says && !footer.includes(fx.says)) fails.push('footer "' + footer + '" does not say "' + fx.says + '"');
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
    const book = workbook(X, "Data", { ...fx.cells, ...(fx.extra || {}) }, fx.ref);
    const seen = new Map();
    for (const size of SIZES) {
      const drawn = await drawSheet(page, FILE, book, size);
      if (drawn.grid && size === SIZES[0]) footers.push(fx.ref + ": " + drawn.grid.footer);
      for (const fail of judge(drawn, fx)) seen.set(fail, [...(seen.get(fail) || []), sizeName(size)]);
    }
    if (seen.size) {
      const list = Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")"));
      parts.push(REL + " (" + fx.label + "): " + list.slice(0, 4).join("; ") + (list.length > 4 ? "; +" + (list.length - 4) + " more" : ""));
    }
  }
  if (parts.length) return broken(parts.join(" | "));
  return held(REL + " at 1440x900 and 390x844: A1500:B1501, A1001:B1002, CZ1500:DA1501 and A1500:A2600 draw every cell at its own address and nothing else, A1:B1500 keeps id at A1 (footers: " + footers.join("; ") + ")");
});
