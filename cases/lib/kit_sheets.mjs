// kit_sheets.mjs — what the kit's verve sheets are, and whether a stylesheet a harness built carries them.
//
//   const { result, css } = await builtWith(t, () => drawAll(t));   // the harness's own call, run with its Vite builds landing in a scratch of its own
//   const lacking = absentSheets(css);                              // [] or one line per sheet the css is missing rules of
//
// The sheets are the ones src/main.tsx and src/shared/ui/index.ts import from shared/ui/verve (the app's /app.css is built from them), read
// from those two files at the call. A sheet's rules are its '.vv-*' / '.ast-*' class selectors, comments removed, or, when it has none
// (tokens.css), its custom properties. Nothing is written outside the case's scratch.

import fs from "node:fs";
import path from "node:path";
import { REPO } from "./task_list_content.mjs";
import { scratchDir } from "./scratch.mjs";

const IMPORT = /import\s+['"]@\/shared\/ui\/verve\/([a-z-]+)\.css['"]/g;
const BUILD_DIR = /^case-stylesheet-build-/;

/** The verve sheet names the app imports, in order of appearance. */
export function sheetNames() {
  const names = [];
  for (const rel of ["src/main.tsx", "src/shared/ui/index.ts"]) {
    for (const m of fs.readFileSync(path.join(REPO, rel), "utf8").matchAll(IMPORT)) if (!names.includes(m[1])) names.push(m[1]);
  }
  return names;
}

/** One sheet's rules: { classes: [".vv-x"], props: ["--y"] }. */
export function rulesOf(name) {
  const text = fs.readFileSync(path.join(REPO, "src/shared/ui/verve", name + ".css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const classes = [...new Set(text.match(/\.(?:vv|ast)-[A-Za-z0-9_-]+/g) || [])];
  const props = [...new Set([...text.matchAll(/(--[A-Za-z0-9-]+)\s*:/g)].map((m) => m[1]))];
  return { classes, props };
}

/** One line per imported sheet whose rules the css lacks: "feedback.css (3 of 41 rules missing: .vv-banner, ...)". */
export function absentSheets(css) {
  const lines = [];
  for (const name of sheetNames()) {
    const { classes, props } = rulesOf(name);
    const wanted = classes.length ? classes : props.map((p) => p + ":");
    if (!wanted.length) { lines.push(name + ".css (reads no rule at all)"); continue; }
    const missing = wanted.filter((w) => !css.includes(w));
    if (missing.length) lines.push(name + ".css (" + missing.length + " of " + wanted.length + " rules missing: " + missing.slice(0, 3).join(", ") + ")");
  }
  return lines;
}

/** Run fn with every Vite build it makes landing in this case's own folder, and read what they built: { result, css }. */
export async function builtWith(t, fn) {
  const root = await scratchDir(t, "sheets-tmp");
  const was = process.env.TMPDIR;
  process.env.TMPDIR = root;
  let result;
  try {
    result = await fn();
  } finally {
    if (was === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = was;
  }
  let css = "";
  for (const d of fs.readdirSync(root).filter((n) => BUILD_DIR.test(n))) {
    const assets = path.join(root, d, "out", "assets");
    if (!fs.existsSync(assets)) continue;
    for (const f of fs.readdirSync(assets)) if (f.endsWith(".css")) css += fs.readFileSync(path.join(assets, f), "utf8");
  }
  return { result, css };
}
