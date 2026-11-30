// protects: rust/transcript-engine/src/search/matcher.rs, cases/engine/engine-search-gates-files-as-rg-ignore-case-and-judges-texts-as-the-chat-search-matcher.mjs
// writes: none
// The transcript engine's search verb and the engine search case's oracle after chat search stopped taking a one-word
// query as a substring (card: Chat search finds 'terror' and 'errors' when you search 'error'). A one-word query is a
// hit only where the word has no letter on either side, case-insensitive; a several-word query is the exact phrase with
// the same letter bounds at its two ends. Each text is one row in a file of its own, every one of them passing the
// ripgrep gate, so the engine's matcher alone decides. The chatSearchMatches oracle of the engine search case is read
// from that file and judged on the same texts (the case itself is never run from here).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const MATCHER = "rust/transcript-engine/src/search/matcher.rs";
const ORACLE_FILE = "cases/engine/engine-search-gates-files-as-rg-ignore-case-and-judges-texts-as-the-chat-search-matcher.mjs";
const RUN_MS = 60000;

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const search = (job) => spawnSync(ENGINE, ["search"], { input: JSON.stringify(job), encoding: "utf8", timeout: RUN_MS, maxBuffer: 64 * 1024 * 1024 });

const QUERIES = [
  { words: ["error"], texts: [["terror alert", false], ["three errors here", false], ["it errored out", false], ["Error: disk full", true], ["an ERROR.", true], ["(error)", true]] },
  { words: ["disk", "full"], texts: [["redisk full", false], ["the disk fully done", false], ["The Disk  full error", true], ["disk\nfull", true]] },
];

/** The oracle function from the engine search case's source, or the reason it cannot be had. */
function readOracle() {
  const abs = path.join(REPO, ORACLE_FILE);
  if (!fs.existsSync(abs)) return { why: ORACLE_FILE + " is gone" };
  const source = fs.readFileSync(abs, "utf8");
  const at = source.indexOf("function chatSearchMatches(");
  if (at < 0) return { why: ORACLE_FILE + " declares no chatSearchMatches" };
  const end = source.indexOf("\n}\n", at);
  if (end < 0) return { why: ORACLE_FILE + ": chatSearchMatches has no closing brace at a line start" };
  try {
    return { fn: new Function("escapeRegex", source.slice(at, end + 2) + "\nreturn chatSearchMatches;")(escapeRegex) };
  } catch (error) {
    return { why: ORACLE_FILE + ": chatSearchMatches would not evaluate: " + String(error?.message ?? error) };
  }
}

runCase(async (t) => {
  const version = spawnSync(ENGINE, ["--version"], { encoding: "utf8", timeout: RUN_MS });
  if (version.error) return cannotRun("the engine " + ENGINE + " would not run (" + (version.error.code || version.error.message) + "): npm run build:engine builds it");
  const said = /^transcript-engine (\S+) protocol (\d+)$/.exec((version.stdout || "").trim());
  if (version.status !== 0 || !said) return cannotRun("--version exited " + version.status + " printing " + JSON.stringify((version.stdout || "").slice(0, 120)));
  const protocol = Number(said[2]);
  const stale = fs.statSync(ENGINE).mtimeMs < fs.statSync(path.join(REPO, MATCHER)).mtimeMs;
  const dir = await scratchDir(t, "engine-search-whole-word");
  const engineWrong = [];
  const oracleWrong = [];
  const oracle = readOracle();
  if (oracle.why) oracleWrong.push(oracle.why);
  let judged = 0;
  for (const [q, query] of QUERIES.entries()) {
    const files = [];
    for (const [k, [text]] of query.texts.entries()) {
      const session = "W" + q + "_" + k;
      const file = path.join(dir, "q" + q + "-" + k + ".jsonl");
      fs.writeFileSync(file, JSON.stringify({ type: "user", sessionId: session, uuid: "w" + q + "_" + k, message: { role: "user", content: text } }) + "\n");
      files.push({ path: file, sessions: [session] });
    }
    const label = JSON.stringify(query.words.join(" "));
    const out = search({ words: query.words, maxPerSession: 2, transparentWrappers: ["/plain"], files });
    if (out.error || out.status !== 0) { engineWrong.push(label + ": search exited " + (out.status ?? out.signal) + " " + String(out.stderr || "").trim().split("\n").pop()); continue; }
    const lines = out.stdout.split("\n").filter((line) => line !== "");
    let head;
    try { head = canonical(JSON.parse(lines[0])); } catch { head = String(lines[0]); }
    if (head !== canonical({ engine: "transcript-engine", protocol, verb: "search" })) { engineWrong.push(label + ": the first line is " + String(lines[0]).slice(0, 120)); continue; }
    const records = lines.slice(1).map((line) => JSON.parse(line));
    if (records.length !== files.length) { engineWrong.push(label + ": " + records.length + " records for " + files.length + " files"); continue; }
    for (const [k, [text, want]] of query.texts.entries()) {
      judged += 1;
      const got = Array.isArray(records[k].matches) && records[k].matches.length > 0;
      if (got !== want) engineWrong.push(label + " " + (got ? "sent a hit on " : "sent none on ") + JSON.stringify(text));
      if (oracle.fn) {
        const says = oracle.fn(query.words, text) === true;
        if (says !== want) oracleWrong.push(label + " " + (says ? "accepts " : "refuses ") + JSON.stringify(text));
      }
    }
  }
  const parts = [];
  if (engineWrong.length) parts.push(MATCHER + " (the release engine" + (stale ? ", built before matcher.rs last changed: npm run build:engine" : "") + "): " + engineWrong.join("; "));
  if (oracleWrong.length) parts.push(ORACLE_FILE + " chatSearchMatches: " + oracleWrong.join("; "));
  if (parts.length) return broken(parts.join(" | "));
  return held(judged + " one-row files over " + QUERIES.length + " queries: the engine and the engine search case's oracle both took only the whole-word texts");
});
