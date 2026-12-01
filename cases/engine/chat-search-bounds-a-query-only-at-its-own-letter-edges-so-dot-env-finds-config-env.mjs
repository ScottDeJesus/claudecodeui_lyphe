// protects: server/modules/providers/services/session-conversations-search.service.ts, rust/transcript-engine/src/search/matcher.rs
// writes: none
// Chat search's whole-word rule bounds a query only at an edge that is itself a letter: 'error' is refused inside
// 'terror', but a query whose edge is punctuation ('.env', '_id', '-v') still finds 'config.env', 'user_id' and
// 'cmd-v', as it did before the whole-word change. Judged in both places that must agree: createWordMatcher's
// matchesQuery (compiled from the service's source with every import an inert stub, nothing of the module run but its
// top-level declarations) and the release transcript engine's search verb over one-row files of the case's own.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SERVICE = "server/modules/providers/services/session-conversations-search.service.ts";
const MATCHER = "rust/transcript-engine/src/search/matcher.rs";
const ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");

const TEXTS = [
  [".env", "copy config.env now", true], [".env", "a .environment file", false],
  ["_id", "the user_id field", true], ["-v", "run cmd-v", true],
  ["error", "terror alert", false], ["error", "Error: disk full", true],
];

function transpile(source) {
  const req = createRequire(path.join(REPO, "package.json"));
  let esbuild = null;
  try { esbuild = req("esbuild"); } catch { esbuild = null; }
  if (esbuild) return esbuild.transformSync(source, { loader: "ts", format: "cjs", target: "es2022" }).code;
  const ts = req("typescript");
  return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
}

const stub = new Proxy(function stub() {}, {
  get: (target, key) => (key === Symbol.toPrimitive ? () => "" : key === "then" ? undefined : stub),
  apply: () => stub,
  construct: () => stub,
});

runCase(async (t) => {
  const abs = path.join(REPO, SERVICE);
  let createWordMatcher;
  try {
    const code = transpile(fs.readFileSync(abs, "utf8")) + "\n;module.exports.__cwm = typeof createWordMatcher === 'function' ? createWordMatcher : undefined;";
    const mod = { exports: {} };
    new Function("require", "module", "exports", "__filename", "__dirname", code)(() => stub, mod, mod.exports, abs, path.dirname(abs));
    createWordMatcher = mod.exports.__cwm;
  } catch (error) {
    return cannotRun("could not compile " + SERVICE + ": " + String(error?.message ?? error).split("\n")[0]);
  }
  if (typeof createWordMatcher !== "function") return broken(SERVICE + " declares no createWordMatcher at its top level");
  const version = spawnSync(ENGINE, ["--version"], { encoding: "utf8", timeout: 60000 });
  if (version.error || version.status !== 0) return cannotRun("the engine " + ENGINE + " would not answer --version: npm run build:engine builds it");
  const dir = await scratchDir(t, "search-letter-edges");
  const svcWrong = [];
  const engWrong = [];
  for (const [k, [query, text, want]] of TEXTS.entries()) {
    const said = createWordMatcher(query, [query]).matchesQuery(text) === true;
    if (said !== want) svcWrong.push(JSON.stringify(query) + (said ? " accepts " : " refuses ") + JSON.stringify(text));
    const file = path.join(dir, "r" + k + ".jsonl");
    fs.writeFileSync(file, JSON.stringify({ type: "user", sessionId: "E" + k, uuid: "e" + k, message: { role: "user", content: text } }) + "\n");
    const out = spawnSync(ENGINE, ["search"], { input: JSON.stringify({ words: [query], maxPerSession: 2, transparentWrappers: [], files: [{ path: file, sessions: ["E" + k] }] }), encoding: "utf8", timeout: 60000 });
    if (out.status !== 0) { engWrong.push(JSON.stringify(query) + ": search exited " + out.status); continue; }
    const record = JSON.parse(out.stdout.trim().split("\n")[1] || "{}");
    const got = Array.isArray(record.matches) && record.matches.length > 0;
    if (got !== want) engWrong.push(JSON.stringify(query) + (got ? " sent a hit on " : " sent none on ") + JSON.stringify(text));
  }
  const parts = [];
  if (svcWrong.length) parts.push(SERVICE + " matchesQuery: " + svcWrong.join("; "));
  if (engWrong.length) parts.push(MATCHER + " (the release engine): " + engWrong.join("; "));
  if (parts.length) return broken(parts.join(" | "));
  return held(TEXTS.length + " texts: both places bound a query only at its letter edges ('.env' finds 'config.env', 'error' refuses 'terror')");
});
