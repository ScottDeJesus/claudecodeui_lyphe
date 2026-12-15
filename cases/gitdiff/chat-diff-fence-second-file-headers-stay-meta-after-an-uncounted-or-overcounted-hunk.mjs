// protects: shared/diff-line-kinds.ts, src/shared/ui/DiffLines.tsx, src/modules/chat/transcript/shapes/DiffBlock.tsx
// writes: none
// Promise: in a chat diff fence of two files with no 'diff --git' between them, after a bare '@@' hunk or one whose
// counts run past its lines, the second file's '--- a/' / '+++ b/' pair (right before its '@@') reads meta in DiffLines
// — the kinds DiffBlock counts — while a '--- …' content line inside a hunk still reads as a removal.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const req = createRequire(path.join(REPO, "package.json"));
const PREFIX = path.join(os.tmpdir(), "case-dashdash-");

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try { return load(); } catch { /* next */ }
  }
  throw new CannotRun("no esbuild: neither the repo's nor tsx's would load");
}

// The entry is bundled from disk with the repo's aliases into the scratch folder and required: no file of the repo is touched.
async function bundle(dir, name, contents, tsconfig) {
  const esbuild = loadEsbuild();
  const outfile = path.join(dir, `${name}.cjs`);
  try {
    await esbuild.build({
      stdin: { contents, resolveDir: REPO, loader: "tsx", sourcefile: `${name}-entry.tsx` },
      bundle: true, platform: "node", format: "cjs", target: "node20", outfile,
      tsconfig: path.join(REPO, tsconfig), jsx: "automatic", logLevel: "silent",
      loader: { ".css": "empty", ".svg": "empty", ".png": "empty" },
      // A CommonJS bundle has no import.meta: modules that build URLs off it get the bundle's own file URL.
      define: { "process.env.NODE_ENV": '"production"', "import.meta.url": "__caseImportMetaUrl", "import.meta.env": "__caseImportMetaEnv" },
      banner: { js: 'var __caseImportMetaUrl = require("node:url").pathToFileURL(__filename).href; var __caseImportMetaEnv = { DEV: false, PROD: true, MODE: "production" };' },
    });
  } catch (e) {
    throw new CannotRun(`bundling ${name} failed — ${String(e.message).split("\n").slice(0, 3).join(" ")}`);
  }
  return createRequire(outfile)(outfile);
}

function git(dir, ...args) {
  return execFileSync("git", ["-c", "user.name=case", "-c", "user.email=case@example.invalid", "-c", "commit.gpgsign=false",
    "-c", "core.hooksPath=/dev/null", "-c", "init.defaultBranch=main", ...args],
    { cwd: dir, encoding: "utf8", env: { ...process.env, HOME: dir, GIT_CONFIG_NOSYSTEM: "1" } });
}

// The opening tag of the row whose whole text is `line`, its React key aside: equal tags mean equal paint.
function rowTag(html, line) {
  const at = html.indexOf(`>${line}</div>`);
  if (at < 0) return null;
  return html.slice(html.lastIndexOf("<div", at), at + 1);
}


const CLIENT = `
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DiffLines } from './src/shared/ui/DiffLines.tsx';
export const draw = (text) => renderToStaticMarkup(createElement(DiffLines, { text }));
`;

const FENCES = {
  "bare @@": ["--- a/x1", "+++ b/x1", "@@", "-old one", "--- sql note one", "+new one", "--- a/y1", "+++ b/y1", "@@", "-o1", "+n1"],
  "overcounted @@": ["--- a/x2", "+++ b/x2", "@@ -1,5 +1,5 @@", "-old two", "--- sql note two", "+new two", " ctx two", "--- a/y2", "+++ b/y2", "@@ -1 +1 @@", "-o2", "+n2"],
};

const scratch = () => fs.mkdtempSync(PREFIX);
const drop = (dir) => { if (dir && dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true }); };
const kindOf = (html, line) => /data-diff-line="([^"]*)"/.exec(rowTag(html, line) ?? "")?.[1] ?? "absent";

await runCase(async () => {
  const dir = scratch();
  try {
    const client = await bundle(dir, "client", CLIENT, "tsconfig.json");
    const wrong = [];
    for (const [label, lines] of Object.entries(FENCES)) {
      const html = client.draw(lines.join("\n"));
      for (const l of lines.filter((x) => /^(---|\+\+\+) [ab]\//.test(x)))
        if (kindOf(html, l) !== "meta") wrong.push(`shared/diff-line-kinds.ts (${label}): header ${JSON.stringify(l)} reads ${kindOf(html, l)}, not meta`);
      const note = lines.find((x) => x.startsWith("--- sql"));
      if (kindOf(html, note) !== "remove") wrong.push(`shared/diff-line-kinds.ts (${label}): content ${JSON.stringify(note)} reads ${kindOf(html, note)}, not remove`);
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("both fences: every file's ---/+++ header pair reads meta and the '--- sql' content line reads remove");
  } finally { drop(dir); }
});
