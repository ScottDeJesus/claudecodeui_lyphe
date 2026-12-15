// protects: server/modules/git/git-status.service.ts, src/shared/utils.ts, src/shared/ui/DiffLines.tsx, src/modules/chat/transcript/shapes/DiffBlock.tsx
// writes: none
// Promise: a working-tree change removing lines that start '--' and adding one that starts '++' keeps them in the Changes
// tab's diff (readGitFileDiff, its own file headers still stripped), and the kit's DiffLines (the chat DiffBlock's lines,
// kinds from src/shared/utils.ts) gives them the kind of a plain removal / addition while every file header stays meta.
// A scratch git repo only.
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

const SERVER = `export { readGitFileDiff } from './server/modules/git/git-status.service.ts';`;
const CLIENT = `
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DiffLines } from './src/shared/ui/DiffLines.tsx';
export const draw = (text) => renderToStaticMarkup(createElement(DiffLines, { text }));
`;

await runCase(async () => {
  const dir = scratch();
  const work = path.join(dir, "repo");
  try {
    const server = await bundle(dir, "server", SERVER, "server/tsconfig.json");
    const client = await bundle(dir, "client", CLIENT, "tsconfig.json");
    fs.mkdirSync(work);
    git(work, "init", "-q");
    put(work, BASE); git(work, "add", "-A"); git(work, "commit", "-qm", "base");
    put(work, NEXT);
    const wrong = [];
    const served = (await server.readGitFileDiff(work, "zq.sql")).split("\n");
    for (const l of ["-plain remove", "--- old sql comment", "----", "+plain add", "+++i;"])
      if (!served.includes(l)) wrong.push(`git-status.service.ts readGitFileDiff: the Changes diff lost ${JSON.stringify(l)}`);
    for (const l of ["--- a/zq.sql", "+++ b/zq.sql"])
      if (served.includes(l)) wrong.push(`git-status.service.ts readGitFileDiff: header ${JSON.stringify(l)} is no longer stripped`);
    const html = client.draw(git(work, "diff"));
    const rem = rowTag(html, "-plain remove");
    const addl = rowTag(html, "+plain add");
    if (!rem || !addl) throw new CannotRun("DiffLines drew no row for the plain '-plain remove' / '+plain add' lines");
    for (const l of ["--- old sql comment", "----"])
      if (rowTag(html, l) !== rem) wrong.push(`src/shared/utils.ts (DiffLines): removed line ${JSON.stringify(l)} is not a removal`);
    for (const l of ["+++i;", "+++ counter"])
      if (rowTag(html, l) !== addl) wrong.push(`src/shared/utils.ts (DiffLines): added line ${JSON.stringify(l)} is not an addition`);
    for (const l of ["--- a/notes.md", "+++ b/notes.md", "--- a/zq.sql", "+++ b/zq.sql"]) {
      const tag = rowTag(html, l);
      if (!tag || !tag.includes('data-diff-line="meta"')) wrong.push(`src/shared/utils.ts (DiffLines): header ${JSON.stringify(l)} is not meta`);
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("readGitFileDiff keeps '--'/'++' content lines with headers stripped; DiffLines kinds them as changes and every file header as meta");
  } finally { drop(dir); }
});
