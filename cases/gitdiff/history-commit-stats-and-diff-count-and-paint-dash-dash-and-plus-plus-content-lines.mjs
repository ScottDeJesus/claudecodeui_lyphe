// protects: src/modules/git-panel/utils/gitPanelUtils.ts, src/modules/git-panel/GitDiffViewer.tsx
// writes: none
// Promise: a commit whose patch removes lines starting '--' and adds one starting '++' reads, on the History card, the
// same +/- per file as git show --numstat (parseCommitFiles), and GitDiffViewer paints those lines as a removal / an
// addition while each file's own '--- a/' and '+++ b/' header lines are not painted as changes. A scratch git repo only.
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

const BASE = { "zq.sql": "alpha\nplain remove\n-- old sql comment\n---\nomega\n", "notes.md": "# Title\n\n---\n\nbody\n" };
const NEXT = { "zq.sql": "alpha\nplain add\n++i;\nomega\n", "notes.md": "# Title\n\nbody\n++ counter\n" };
const put = (dir, files) => { for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), t); };
const scratch = () => fs.mkdtempSync(PREFIX);
const drop = (dir) => { if (dir && dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true }); };

const ENTRY = `
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseCommitFiles } from './src/modules/git-panel/utils/gitPanelUtils.ts';
import GitDiffViewer from './src/modules/git-panel/GitDiffViewer.tsx';
export const run = (show) => ({ summary: parseCommitFiles(show), html: renderToStaticMarkup(createElement(GitDiffViewer, { diff: show, isMobile: false })) });
`;

await runCase(async () => {
  const dir = scratch();
  try {
    const mod = await bundle(dir, "history", ENTRY, "tsconfig.json");
    git(dir, "init", "-q");
    put(dir, BASE); git(dir, "add", "-A"); git(dir, "commit", "-qm", "base");
    put(dir, NEXT); git(dir, "add", "-A"); git(dir, "commit", "-qm", "change");
    const show = git(dir, "show", "HEAD");
    const numstat = git(dir, "show", "--numstat", "--format=", "HEAD").trim().split("\n").map((l) => l.split("\t"));
    const { summary, html } = mod.run(show);
    const wrong = [];
    for (const [ins, del, file] of numstat) {
      const f = summary.files.find((x) => x.path === file);
      if (!f || f.insertions !== Number(ins) || f.deletions !== Number(del))
        wrong.push(`gitPanelUtils.ts parseCommitFiles: ${file} reads +${f?.insertions} -${f?.deletions} where git numstat says +${ins} -${del}`);
    }
    const rem = rowTag(html, "-plain remove");
    const addl = rowTag(html, "+plain add");
    if (!rem || !addl) throw new CannotRun("GitDiffViewer drew no row for the plain '-plain remove' / '+plain add' lines");
    for (const l of ["--- old sql comment", "----"])
      if (rowTag(html, l) !== rem) wrong.push(`GitDiffViewer.tsx: removed line ${JSON.stringify(l)} is not painted as a removal`);
    for (const l of ["+++i;", "+++ counter"])
      if (rowTag(html, l) !== addl) wrong.push(`GitDiffViewer.tsx: added line ${JSON.stringify(l)} is not painted as an addition`);
    for (const l of ["--- a/zq.sql", "--- a/notes.md"]) if (rowTag(html, l) === rem) wrong.push(`GitDiffViewer.tsx: header ${JSON.stringify(l)} is painted as a removal`);
    for (const l of ["+++ b/zq.sql", "+++ b/notes.md"]) if (rowTag(html, l) === addl) wrong.push(`GitDiffViewer.tsx: header ${JSON.stringify(l)} is painted as an addition`);
    if (wrong.length) return broken(wrong.join("; "));
    return held(`parseCommitFiles matches numstat on ${numstat.length} files (+${summary.totalInsertions} -${summary.totalDeletions}); GitDiffViewer paints '--'/'++' content lines as changes and headers as headers`);
  } finally { drop(dir); }
});
