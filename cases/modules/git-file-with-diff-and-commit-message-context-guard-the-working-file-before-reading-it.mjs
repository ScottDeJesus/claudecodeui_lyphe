// protects: server/modules/git/git.routes.ts
// writes: none
// The two git routes that read a working-tree file a client names guard it before they read: GET /file-with-diff checks that
// the path is a regular file (isFile) and holds its size under a ceiling before the read, and POST /generate-commit-message's
// untracked-file context reads no file whole (it keeps 1000 characters) and checks isFile. Judged on the routes' source, with
// the bodies of the helpers each handler calls (in this file or imported from server/) read beside it: the second route makes
// an AI call, so it is never run here.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const REAL = path.join(ROOT, "server/modules/git/git.routes.ts");
const FILE = process.env.GIT_ROUTES_FILE || REAL;
const IS_FILE = /\.isFile\(\)/;
const CEILING = /\.size\s*>|>=?\s*[\w.]*\.size\b|\bsize\s*>/;
const WHOLE_READ = /\breadFile\s*\(/;

function definitionIn(text, name) {
  const at = text.search(new RegExp("(function\\s+" + name + "\\b|(const|let)\\s+" + name + "\\s*=)"));
  return at < 0 ? "" : text.slice(at, at + 4000);
}

/** The handler's own text plus the bodies of what it calls, one level deep, local or imported from server/. */
function withHelpers(handler, src) {
  const imports = new Map();
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    for (const raw of m[1].split(",")) {
      const name = raw.trim().split(/\s+as\s+/).pop();
      if (name) imports.set(name.replace(/^type\s+/, ""), m[2]);
    }
  }
  let text = handler;
  const called = new Set([...handler.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]));
  for (const name of called) {
    const local = definitionIn(src, name);
    if (local) { text += "\n" + local; continue; }
    const spec = imports.get(name);
    if (!spec || !(spec.startsWith("@/") || spec.startsWith("."))) continue;
    const base = spec.startsWith("@/") ? path.join(ROOT, "server", spec.slice(2)) : path.resolve(path.dirname(REAL), spec);
    for (const candidate of [base.replace(/\.js$/, ".ts"), base, base + ".ts", path.join(base, "index.ts")]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) { text += "\n" + definitionIn(fs.readFileSync(candidate, "utf8"), name); break; }
    }
  }
  return text;
}

runCase(async () => {
  let src;
  try { src = fs.readFileSync(FILE, "utf8"); } catch (e) { return cannotRun("git.routes.ts would not read: " + String(e?.message ?? e)); }
  const lineOf = (i) => src.slice(0, i).split("\n").length;
  const handler = (start) => {
    const i = src.indexOf(start);
    if (i < 0) return null;
    const j = src.indexOf("\nrouter.", i + 1);
    return { at: i, text: src.slice(i, j < 0 ? undefined : j) };
  };
  const diff = handler("router.get('/file-with-diff'");
  const commit = handler("router.post('/generate-commit-message'");
  if (!diff || !commit) return cannotRun("git.routes.ts has no " + (!diff ? "GET /file-with-diff" : "POST /generate-commit-message") + " handler to judge");

  const wrong = [];
  const diffText = withHelpers(diff.text, src);
  const diffRead = diff.text.search(WHOLE_READ);
  const diffLine = lineOf(diff.at + (diffRead < 0 ? 0 : diffRead));
  const diffMissing = [];
  if (!IS_FILE.test(diffText)) diffMissing.push("no isFile check");
  if (!CEILING.test(diffText)) diffMissing.push("no size ceiling");
  if (diffMissing.length) wrong.push("git.routes.ts:" + diffLine + " GET /file-with-diff reads the working-tree file with " + diffMissing.join(" and "));

  const commitText = withHelpers(commit.text, src);
  const commitRead = commit.text.search(WHOLE_READ);
  const commitMissing = [];
  if (commitRead >= 0) commitMissing.push("reads each untracked file whole to keep 1000 characters");
  if (!IS_FILE.test(commitText)) commitMissing.push("has no isFile check");
  if (commitMissing.length) wrong.push("git.routes.ts:" + lineOf(commit.at + (commitRead < 0 ? 0 : commitRead)) + " POST /generate-commit-message " + commitMissing.join(" and "));

  if (wrong.length) return broken(wrong.join("; "));
  return held("git.routes.ts: GET /file-with-diff checks isFile and a size ceiling before its read; POST /generate-commit-message reads no untracked file whole and checks isFile");
});
