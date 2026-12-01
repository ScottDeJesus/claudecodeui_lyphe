// protects: server/modules/providers/services/session-conversations-search.service.ts
// writes: none
// Chat search's createWordMatcher after it stopped taking a one-word query as a substring (card: Chat search finds 'terror'
// and 'errors' when you search 'error'): matchesQuery accepts a one-word query only where the word has no letter on either
// side, case-insensitive, and a several-word query only as the exact phrase with the same letter bounds at its two ends;
// buildSnippet highlights only those occurrences. createWordMatcher is not exported and its module opens the database
// when imported, so the case compiles the file's source with every import stood in by an inert stub and takes
// createWordMatcher from it: nothing of the module runs but its top-level declarations.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = "server/modules/providers/services/session-conversations-search.service.ts";

/** TypeScript to CommonJS with the repo's own esbuild, else its typescript. */
function transpile(source) {
  const req = createRequire(path.join(REPO, "package.json"));
  let esbuild = null;
  try { esbuild = req("esbuild"); } catch { esbuild = null; }
  if (esbuild) return esbuild.transformSync(source, { loader: "ts", format: "cjs", target: "es2022" }).code;
  const ts = req("typescript");
  return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
}

/** Answers every read, call and new with itself: an import the matcher never touches. */
const stub = new Proxy(function stub() {}, {
  get: (target, key) => (key === Symbol.toPrimitive ? () => "" : key === "then" ? undefined : stub),
  apply: () => stub,
  construct: () => stub,
});

const MATCHES = [
  { query: "error", words: ["error"], texts: [["terror alert", false], ["three errors here", false], ["it errored out", false], ["Error: disk full", true], ["an ERROR.", true], ["(error)", true]] },
  { query: "disk full", words: ["disk", "full"], texts: [["redisk full", false], ["the disk fully done", false], ["The Disk  full error", true], ["disk\nfull", true]] },
];
const SNIPPETS = [
  { query: "error", words: ["error"], text: "terror then error", want: [{ start: 12, end: 17 }] },
  { query: "disk full", words: ["disk", "full"], text: "redisk full then disk full", want: [{ start: 17, end: 26 }] },
];

runCase(async () => {
  const abs = path.join(REPO, FILE);
  if (!fs.existsSync(abs)) return broken(FILE + " is gone: chat search's matcher has no file to be read from");
  let createWordMatcher;
  try {
    const code = transpile(fs.readFileSync(abs, "utf8"))
      + "\n;module.exports.__createWordMatcher = typeof createWordMatcher === 'function' ? createWordMatcher : undefined;";
    const mod = { exports: {} };
    new Function("require", "module", "exports", "__filename", "__dirname", code)(() => stub, mod, mod.exports, abs, path.dirname(abs));
    createWordMatcher = mod.exports.__createWordMatcher;
  } catch (error) {
    return cannotRun("could not compile " + FILE + " to read createWordMatcher: " + String(error?.message ?? error).split("\n")[0]);
  }
  if (typeof createWordMatcher !== "function") return broken(FILE + " declares no createWordMatcher at its top level");
  const wrong = [];
  const notes = [];
  for (const { query, words, texts } of MATCHES) {
    const { matchesQuery } = createWordMatcher(query, words);
    for (const [text, want] of texts) {
      const got = matchesQuery(text) === true;
      notes.push(JSON.stringify(query) + " " + (got ? "takes " : "refuses ") + JSON.stringify(text));
      if (got !== want) wrong.push("matchesQuery(" + JSON.stringify(query) + ") " + (got ? "accepts " : "refuses ") + JSON.stringify(text) + (want ? ", a whole-word hit" : ", which holds the query only inside a longer word"));
    }
  }
  for (const { query, words, text, want } of SNIPPETS) {
    const { highlights } = createWordMatcher(query, words).buildSnippet(text);
    const got = JSON.stringify((highlights || []).map(({ start, end }) => ({ start, end })));
    if (got !== JSON.stringify(want)) wrong.push("buildSnippet(" + JSON.stringify(query) + ") on " + JSON.stringify(text) + " highlights " + got + ", not the whole-word " + JSON.stringify(want));
  }
  if (wrong.length) return broken(FILE + ": " + wrong.join("; "));
  return held(FILE + " createWordMatcher judged whole-word: " + notes.join(", ") + "; both snippets highlight only the bounded occurrence");
});
