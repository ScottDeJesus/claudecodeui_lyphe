// The Files tab's sheet preview draws a workbook whose used range starts past column CV at the sheet's own addresses: a
// CZ1:DA2 sheet and an XFA1:XFD3 sheet each show every filled cell under its own column letter and row number, no filled
// cell drawn anywhere else, and a footer that does not claim "the first 100 columns" (card c-2683, a regression of
// c-2619, whose fix pinned the grid's window to A1:CV and so drew 100 empty columns for these sheets). A sheet starting at
// A1 that runs past CV (A1:CZ1) keeps c-2619's from-A1 drawing: its "id" stays at A1.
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

function fixtures(X) {
  const far = {};
  for (const col of ["XFA", "XFB", "XFC", "XFD"]) for (const row of [1, 2, 3]) far[col + row] = "v-" + col + row;
  return [
    { label: "a CZ1:DA2 sheet", cells: { CZ1: "far", DA1: "right", CZ2: "x1", DA2: "x2" }, ref: "CZ1:DA2", farRight: true },
    { label: "an XFA1:XFD3 sheet", cells: far, ref: "XFA1:XFD3", farRight: true },
    { label: "an A1:CZ1 sheet", cells: { A1: "id" }, ref: "A1:CZ1", farRight: false, extra: { CZ1: "cut" } },
  ];
}

/** Every non-empty drawn cell as text -> address ("B3"). */
function drawnCells(grid) {
  const out = new Map();
  for (const row of grid.rows) {
    row.cells.forEach((text, i) => {
      if (text) out.set(text, (grid.letters[i] || "?") + row.num);
    });
  }
  return out;
}

function judge(drawn, fx) {
  if (drawn.fail) return [drawn.fail];
  const fails = [];
  const seen = drawnCells(drawn.grid);
  for (const [want, text] of Object.entries(fx.cells)) {
    const at = seen.get(text);
    if (at !== want) fails.push('"' + text + '" drawn at ' + (at || "nowhere") + ", want " + want);
  }
  const known = new Set(Object.values(fx.cells));
  for (const [text, at] of seen) if (!known.has(text)) fails.push('"' + text + '" drawn at ' + at + " but is not a cell the grid should show there");
  if (drawn.grid.letters.length > 100) fails.push(drawn.grid.letters.length + " columns drawn, over the 100 the grid allows");
  if (fx.farRight && /first 100 columns/.test(drawn.grid.footer || "")) fails.push('footer says "' + drawn.grid.footer + '"');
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
  for (const fx of fixtures(X)) {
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
  return held(REL + " at 1440x900 and 390x844: CZ1:DA2 and XFA1:XFD3 draw every cell at its own address and nothing else, A1:CZ1 keeps id at A1 (footers: " + footers.join("; ") + ")");
});