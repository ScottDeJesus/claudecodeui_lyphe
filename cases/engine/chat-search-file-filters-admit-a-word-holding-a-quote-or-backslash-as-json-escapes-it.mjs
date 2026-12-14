// protects: rust/transcript-engine/src/search/gate.rs, server/modules/providers/services/session-conversations-search.service.ts, cases/engine/engine-search-gates-files-as-rg-ignore-case-and-judges-texts-as-the-chat-search-matcher.mjs
// writes: none
// Chat search's file filters read the raw JSONL bytes, where a quote is written \" and a backslash \\. A word holding
// either must still admit the file that holds its text: the release engine's search gate (gate.rs) sends the row, and
// findMatchedFileKeys (the ripgrep pass of session-conversations-search.service.ts, compiled from source with every
// import but node's builtins, ripgrep's path and the spawn helper an inert stub) keeps the file, in per-word and
// exact-phrase mode. A row without the quotes or the path is still refused by both. The engine oracle case, whose gate
// oracle is a ripgrep run, must carry a query word holding a quote or backslash, so it judges this edge too.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const GATE = "rust/transcript-engine/src/search/gate.rs";
const SERVICE = "server/modules/providers/services/session-conversations-search.service.ts";
const ORACLE = "cases/engine/engine-search-gates-files-as-rg-ignore-case-and-judges-texts-as-the-chat-search-matcher.mjs";
const ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const RG = path.join(REPO, "node_modules/@vscode/ripgrep/bin/rg");
const RUN_MS = 60000;

const HOLDING = 'run C:\\temp\\x and say "hello" now';
const PLAIN = "run C temp x and say hello now";
// [the raw query as typed, the words chat search splits it into]
const QUERIES = [
  ['"hello"', ['"hello"']],
  ['C:\\temp\\x', ['c:\\temp\\x']],
  ['say "hello"', ['say', '"hello"']],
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

function loadFindMatchedFileKeys() {
  const abs = path.join(REPO, SERVICE);
  const real = createRequire(abs);
  const requireFor = (name) => {
    if (name.startsWith("node:")) { const mod = real(name); return { ...mod, default: mod, __esModule: true }; }
    if (name === "@vscode/ripgrep") return { rgPath: RG };
    if (name.includes("spawn-helper")) return { spawnViaHelper: (cmd, args, options) => spawn(cmd, args, options) };
    return stub;
  };
  const code = transpile(fs.readFileSync(abs, "utf8")) + "\n;module.exports.__fm = typeof findMatchedFileKeys === 'function' ? findMatchedFileKeys : undefined;";
  const mod = { exports: {} };
  new Function("require", "module", "exports", "__filename", "__dirname", code)(requireFor, mod, mod.exports, abs, path.dirname(abs));
  return mod.exports.__fm;
}

/** The oracle case's query words, each `words: [...]` literal of its QUERIES evaluated with its U helper. */
function oracleWords() {
  const source = fs.readFileSync(path.join(REPO, ORACLE), "utf8");
  const start = source.indexOf("const QUERIES");
  if (start < 0) return null;
  const block = source.slice(start, source.indexOf("\n];", start));
  const U = (...codes) => String.fromCharCode(...codes);
  const words = [];
  for (const m of block.matchAll(/words:\s*(\[[^\]]*\])/g)) {
    try { words.push(...new Function("U", "return " + m[1])(U)); } catch { /* a literal that will not evaluate holds no word we can judge */ }
  }
  return words;
}

runCase(async (t) => {
  if (!fs.existsSync(RG)) return cannotRun("no ripgrep at " + RG);
  const version = spawnSync(ENGINE, ["--version"], { encoding: "utf8", timeout: RUN_MS });
  if (version.error || version.status !== 0) return cannotRun("the engine " + ENGINE + " would not answer --version: npm run build:engine builds it");
  let findMatchedFileKeys;
  try { findMatchedFileKeys = loadFindMatchedFileKeys(); } catch (error) {
    return cannotRun("could not compile " + SERVICE + ": " + String(error?.message ?? error).split("\n")[0]);
  }
  const dir = await scratchDir(t, "search-quote-backslash");
  const row = (text, k) => JSON.stringify({ type: "user", sessionId: "Q" + k, uuid: "q" + k, message: { role: "user", content: text } }) + "\n";
  const holding = path.join(dir, "holding.jsonl");
  const plain = path.join(dir, "plain.jsonl");
  fs.writeFileSync(holding, row(HOLDING, 0));
  fs.writeFileSync(plain, row(PLAIN, 1));

  const gateWrong = [];
  const svcWrong = [];
  for (const [raw, words] of QUERIES) {
    const label = JSON.stringify(words);
    const out = spawnSync(ENGINE, ["search"], { input: JSON.stringify({ words, maxPerSession: 5, transparentWrappers: [], files: [{ path: holding, sessions: ["Q0"] }, { path: plain, sessions: ["Q1"] }] }), encoding: "utf8", timeout: RUN_MS });
    if (out.status !== 0) { gateWrong.push(label + ": search exited " + out.status); }
    else {
      const lines = out.stdout.trim().split("\n");
      const rec = (k) => { try { return JSON.parse(lines[1 + k] || "{}"); } catch { return {}; } };
      const hit = (r) => Array.isArray(r.matches) && r.matches.length > 0;
      if (!hit(rec(0))) gateWrong.push(label + " sent none on the row holding it (" + String(lines[1]).slice(0, 60) + ")");
      if (hit(rec(1))) gateWrong.push(label + " sent a hit on the row without it");
    }
    if (typeof findMatchedFileKeys !== "function") continue;
    const entries = [holding, plain].map((p) => ({ absolutePath: p, normalizedPath: path.resolve(p) }));
    let kept;
    try { kept = await findMatchedFileKeys(entries, raw, words); } catch (error) { svcWrong.push(label + ": threw " + String(error?.message ?? error).split("\n")[0]); continue; }
    if (!kept.has(path.resolve(holding))) svcWrong.push(label + " refused the file holding it");
    if (kept.has(path.resolve(plain))) svcWrong.push(label + " kept the file without it");
  }
  if (typeof findMatchedFileKeys !== "function") svcWrong.push("declares no findMatchedFileKeys at its top level");

  const parts = [];
  if (gateWrong.length) parts.push(GATE + " (the release engine): " + gateWrong.join("; "));
  if (svcWrong.length) parts.push(SERVICE + " findMatchedFileKeys: " + svcWrong.join("; "));
  const words = oracleWords();
  if (!words) parts.push(ORACLE + ": no QUERIES block");
  else if (!words.some((w) => typeof w === "string" && /["\\]/.test(w))) parts.push(ORACLE + ": none of its " + words.length + " query words holds a quote or backslash");
  if (parts.length) return broken(parts.join(" | "));
  return held(QUERIES.length + " queries: the engine gate and the ripgrep filter both admit the row holding '\"hello\"' and 'c:\\temp\\x' and refuse the row without them; the oracle case judges a quote/backslash word");
});