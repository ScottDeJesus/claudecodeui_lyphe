// protects: cases/lib/agents_settings.mjs, cases/shell/picking-cards-walked-at-once-puts-the-width-alone-and-draws-the-number-read-back.mjs, cases/shell/settings-agents-draws-the-days-before-a-waiting-card-moves-up-and-says-off-for-zero.mjs, cases/shell/the-bug-board-rows-draw-the-dispatchers-numbers-and-say-unknown-never-the-defaults-when-the-read.mjs, cases/shell/the-sort-confidence-field-writes-a-number-in-bounds-on-leaving-and-says-not-saved-for-one-outside.mjs, src/modules/settings/tabs/agents-settings/sections/content/RunnerBugBoardRow.tsx
// writes: none
//
// Every Settings → Agents case opens the tab through cases/lib/agents_settings.mjs and reads its rows by the handles the
// lib and the cases name. When src/ stops drawing a handle (a35a7416f took the Cards walked at once width row out, and
// with it data-runner-bug-board-width), a case still waiting on it ends CANNOT RUN after 30 s and the tab goes unwatched.
// This reads the tree, nothing else: every [data-…] and #id in the lib's selector constants (an :is() of alternates is
// skipped, one alternate drawn is enough), every data-runner-bug-board-* literal in any file under cases/, and every name
// a case imports from the lib. A handle must be drawn somewhere in src/, an imported name must be a lib export. The
// BROKEN line names each file that fails and what it reads. AGENTS_CASES_ROOT points the read at another tree.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = process.env.AGENTS_CASES_ROOT || fileURLToPath(new URL("../..", import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const LIB = "cases/lib/agents_settings.mjs";
const BOARD = new RegExp("data-runner-bug" + "-board-[a-z0-9-]*[a-z0-9]", "g");
const LIB_IMPORT = /import\s*\{([^}]*)\}\s*from\s*["'][^"']*\/agents_settings\.mjs["']/g;
const LIB_EXPORT = /export\s+(?:async\s+)?(?:const|let|function|class)\s+([A-Za-z_$][\w$]*)/g;
const LIB_CONST = /(?:export\s+)?const\s+([A-Z][A-Z0-9_]*)\s*=\s*(["'])(.*?)\2\s*;/g;

function files(dir, keep, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files(path, keep, out);
    else if (keep(entry.name)) out.push(path);
  }
  return out;
}

const escape = (s) => s.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");

runCase(async () => {
  const srcFiles = files(join(ROOT, "src"), (n) => /\.(tsx?|jsx?|mjs)$/.test(n));
  if (srcFiles.length === 0) return broken("read no file under " + join(ROOT, "src") + ": nothing to judge the handles against");
  const src = srcFiles.map((p) => readFileSync(p, "utf8")).join("\n");
  const drawn = (attr) => new RegExp(escape(attr) + "(?![a-z0-9-])").test(src);
  const given = (id) => new RegExp("[\"'\\x60]" + escape(id) + "[\"'\\x60]").test(src);

  const libPath = join(ROOT, LIB);
  if (!existsSync(libPath)) return broken(LIB + " is gone: every Settings → Agents case imports it");
  const lib = readFileSync(libPath, "utf8");
  const exported = new Set([...lib.matchAll(LIB_EXPORT)].map((m) => m[1]));
  const faults = new Map();
  const fault = (file, what) => {
    if (!faults.has(file)) faults.set(file, []);
    if (!faults.get(file).includes(what)) faults.get(file).push(what);
  };
  const handles = new Set();

  for (const m of lib.matchAll(LIB_CONST)) {
    const [, name, , value] = m;
    if (value.startsWith(":is(")) continue;
    for (const a of value.matchAll(/\[(data-[a-z0-9-]+)/g)) {
      handles.add(a[1]);
      if (!drawn(a[1])) fault(LIB, name + " reads [" + a[1] + "], which src/ no longer draws");
    }
    for (const i of value.matchAll(/#([a-z][\w-]*)/g)) {
      handles.add("#" + i[1]);
      if (!given(i[1])) fault(LIB, name + " reads #" + i[1] + ", an id src/ no longer gives");
    }
  }

  let importers = 0;
  for (const path of files(join(ROOT, "cases"), (n) => /\.(mjs|ts)$/.test(n))) {
    if (path === SELF) continue;
    const rel = relative(ROOT, path);
    const text = readFileSync(path, "utf8");
    if (rel !== LIB) {
      for (const h of text.matchAll(BOARD)) {
        handles.add(h[0]);
        if (!drawn(h[0])) fault(rel, "reads " + h[0] + ", which src/ no longer draws");
      }
    }
    for (const im of text.matchAll(LIB_IMPORT)) {
      importers += 1;
      for (const raw of im[1].split(",")) {
        const name = raw.trim().split(/\s+as\s+/)[0].trim();
        if (name && !exported.has(name)) fault(rel, "imports " + name + ", which " + LIB + " does not export");
      }
    }
  }

  if (importers === 0) return broken("no file under cases/ imports " + LIB + ": the scan found none of the Settings → Agents cases");
  if (faults.size > 0) return broken([...faults].map(([f, w]) => f + ": " + w.join("; ")).join(" | "));
  return held(importers + " files import " + LIB + " and every name they import is exported; the " + handles.size +
    " handles read (" + [...handles].sort().join(", ") + ") are all drawn in src/");
});
