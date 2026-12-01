// protects: src/modules/test-suite/index.ts, src/modules/test-suite/CaseWordBadge.tsx, src/modules/test-suite/CaseCureBadge.tsx, src/modules/test-suite/CaseSentence.tsx, src/modules/roadmap/modals/FeatureCases.tsx, src/modules/kanban/dashboard/DashboardCases.tsx
// writes: none
//
// THE THREE CASE PIECES HAVE ONE HOME (test-suite-screen phase 3; the house rule "purge every occurrence of the old
// version"). The word badge, the cure badge and the three-line sentence left the roadmap and kanban modules for
// src/modules/test-suite and its barrel, and their first owners import them back from '@/modules/test-suite' — the
// barrel, never a file past it. No copy, no old name and no re-export shim stays behind in roadmap or kanban, so a
// later change to how a case's word is drawn is made in one place and reaches every screen.
//
// The files are read as text, comments left out; nothing is imported or run.

import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FOLDER = path.join(REPO, "src/modules/test-suite");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
async function source(rel) {
  try {
    return code(await readFile(path.join(REPO, rel), "utf8"));
  } catch {
    return null;
  }
}
async function onDisk(rel) {
  try {
    await stat(path.join(REPO, rel));
    return true;
  } catch {
    return false;
  }
}
async function filesUnder(dir) {
  const out = [];
  let ents;
  try {
    ents = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of ents) {
    if (ent.name === "node_modules" || ent.name === "story") continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...(await filesUnder(full)));
    else out.push(full);
  }
  return out;
}
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

const BARREL_SPEC = "@/modules/test-suite";
// The old pieces' own declarations and the old file's name; StateLine's alias of ROADMAP_FEATURE_WORD_KEYS as WORD_KEYS is
// another table and is not one of them.
const OLD = /\b(?:const|let|var)\s+(WORD_KEYS|WORD_TONES|CURE_WORDS)\b|\b(DashboardCaseSentence)\b/;
// The words only the moved pieces read: a copy under another name still asks them.
const THEIR_WORDS = /['"`](roadmap\.cases\.word\.[A-Za-z]+|kanban\.dashboard\.cases\.cure\.[A-Za-z]+|kanban\.dashboard\.cases\.sentence(?:Whole|Less))['"`]/;

function importedFrom(text, spec) {
  const names = new Set();
  for (const m of text.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    if (m[2] !== spec) continue;
    for (const part of m[1].split(",")) {
      const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0];
      if (name) names.add(name);
    }
  }
  return names;
}

async function exportedBy(rel, seen = new Set()) {
  const names = new Set();
  if (seen.has(rel)) return names;
  seen.add(rel);
  const text = await source(rel);
  if (text === null) return names;
  for (const m of text.matchAll(/export\s*(?:type\s*)?\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const bits = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/);
      const name = (bits[1] ?? bits[0]).trim();
      if (name) names.add(name);
    }
  }
  for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of text.matchAll(/export\s*\*\s*from\s*['"](\.[^'"]+)['"]/g)) {
    const base = path.join(path.dirname(rel), m[1]);
    for (const ext of ["", ".ts", ".tsx", "/index.ts"]) {
      if (await onDisk(base + ext)) {
        for (const n of await exportedBy(base + ext, seen)) names.add(n);
        break;
      }
    }
  }
  return names;
}

runCase(async () => {
  const wrong = [];
  const index = "src/modules/test-suite/index.ts";
  if (!(await onDisk(index))) return broken("src/modules/test-suite/index.ts is not on disk");
  const exported = await exportedBy(index);
  for (const name of ["CaseWordBadge", "caseWordTone", "CaseCureBadge", "CaseSentence"]) if (!exported.has(name)) wrong.push("the barrel does not export " + name);
  for (const [file, name] of [["CaseWordBadge.tsx", "CaseWordBadge"], ["CaseCureBadge.tsx", "CaseCureBadge"], ["CaseSentence.tsx", "CaseSentence"]]) {
    const text = await source("src/modules/test-suite/" + file);
    if (text === null) wrong.push("src/modules/test-suite/" + file + " is not on disk");
    else if (!new RegExp("export\\s+(?:function|const)\\s+" + name + "\\b").test(text)) wrong.push(file + " does not export " + name);
  }
  if (await onDisk("src/modules/kanban/dashboard/DashboardCaseSentence.tsx")) wrong.push("src/modules/kanban/dashboard/DashboardCaseSentence.tsx is still on disk");
  const owners = [
    ["src/modules/roadmap/modals/FeatureCases.tsx", ["CaseWordBadge", "caseWordTone"]],
    ["src/modules/kanban/dashboard/DashboardCases.tsx", ["CaseCureBadge", "CaseSentence"]],
  ];
  for (const [rel, wants] of owners) {
    const text = await source(rel);
    if (text === null) { wrong.push(rel + " is not on disk"); continue; }
    const names = importedFrom(text, BARREL_SPEC);
    const missing = wants.filter((w) => !names.has(w));
    if (missing.length > 0) wrong.push(path.basename(rel) + " does not import " + missing.join(", ") + " from '" + BARREL_SPEC + "'");
  }
  let read = 0;
  for (const dir of ["src/modules/roadmap", "src/modules/kanban"]) {
    for (const file of (await filesUnder(path.join(REPO, dir))).filter((f) => /\.(ts|tsx)$/.test(f))) {
      read += 1;
      const text = code(await readFile(file, "utf8"));
      const rel = path.relative(REPO, file);
      const old = OLD.exec(text);
      if (old) wrong.push(rel + " still holds " + (old[1] ?? old[2]));
      const word = THEIR_WORDS.exec(text);
      if (word) wrong.push(rel + " still asks " + word[1] + ", a word of the moved pieces");
      if (/export\s*(?:type\s*)?(?:\*|\{[^}]*\})\s*from\s*['"]@\/modules\/test-suite/.test(text)) wrong.push(rel + " re-exports the test-suite barrel");
      if (/from\s*['"]@\/modules\/test-suite\//.test(text)) wrong.push(rel + " imports from a file past the test-suite barrel");
    }
  }
  return verdict(wrong, "the barrel exports CaseWordBadge, caseWordTone, CaseCureBadge and CaseSentence from their own files; FeatureCases and DashboardCases import them from '@/modules/test-suite'; " + read + " roadmap and kanban files hold no old declaration, moved word, shim or deep import, and DashboardCaseSentence.tsx is gone");
});
