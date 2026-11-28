// protects: rust/transcript-engine/src/tail.rs, rust/transcript-engine/src/lines.rs, rust/transcript-engine/src/main.rs, rust/transcript-engine/src/serve.rs
// writes: none
//
// The live tail's windowed read (rust-transcript-readers-rest, seam 5): transcript-engine tail reads at most window bytes
// at offset, never past size, and answers one record {"next","calls","skipped"}. calls, in line then block order, are the
// object elements of message.content (an array) whose type is "tool_use" and whose name is a string, from lines that are
// objects and not turn lookalikes; input as written, absent when the block has none; next is the byte after the last
// newline read (a byte count: the transcript carries multi-byte text). The same record comes one-shot (header verb "tail")
// and over serve (whose header lists "tail"), each answer there ending ["done",id].

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const WAIT_MS = 30000;

const parsed = (line) => { try { return JSON.parse(line); } catch { return undefined; } };
/** Keys sorted at every depth: serde_json writes an object's keys in its own order, and the promise is about values. */
const sorted = (value) => Array.isArray(value) ? value.map(sorted)
  : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value;
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const bytes = (...parts) => parts.reduce((sum, part) => sum + Buffer.byteLength(part), 0);
const turn = (type, role, content) => JSON.stringify({ type, message: { role, content } }) + "\n";
const unrunnable = (error) => "the engine " + ENGINE + " would not run (" + (error.code || error.message) + "): npm run build:engine builds it";

/** One one-shot run of tail: its exit, header and records. */
function oneShot(job) {
  const run = spawnSync(ENGINE, ["tail"], { input: JSON.stringify(job), encoding: "utf8", timeout: WAIT_MS });
  // A binary that exits before it reads its job (an unknown verb) closes its stdin: EPIPE is its answer, not a failure to run.
  if (run.error && run.error.code !== "EPIPE") return { fault: unrunnable(run.error) };
  const lines = run.stdout.split("\n").filter((line) => line !== "");
  return { code: run.status, header: parsed(lines[0]), records: lines.slice(1).map(parsed), stderr: run.stderr.trim().split("\n").pop() };
}

/** One serve process asked each job as a tail request (ids 1..n), stdin then closed: its header and every later line. */
function serve(jobs) {
  return new Promise((resolve) => {
    const child = spawn(ENGINE, ["serve"], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.stdin.on("error", () => undefined);
    const killer = setTimeout(() => child.kill("SIGKILL"), WAIT_MS);
    child.once("error", (error) => { clearTimeout(killer); resolve({ fault: unrunnable(error) }); });
    child.once("close", (code, signal) => {
      clearTimeout(killer);
      const lines = out.split("\n").filter((line) => line !== "").map(parsed);
      resolve({ code, signal, header: lines[0], lines: lines.slice(1), stderr: err.trim().split("\n").pop() });
    });
    child.stdin.end(jobs.map((job, i) => JSON.stringify({ id: i + 1, verb: "tail", args: [], job })).join("\n") + "\n");
  });
}

runCase(async (t) => {
  const dir = await scratchDir(t, "engine-tail-calls");
  const file = path.join(dir, "s1.jsonl");
  const history = turn("assistant", "assistant", [{ type: "tool_use", id: "g", name: "Glob", input: { pattern: "*.ts" } }]);
  const edit = { file_path: "/tmp/naïve ✓.txt", old_string: "a", new_string: "b — ✓" };
  const deep = { queries: ["q"], nested: { deep: [1, "two", null, true] } };
  const first = [
    turn("assistant", "assistant", [
      { type: "text", text: "héllo" },
      { type: "tool_use", id: "a", name: "Edit", input: edit },
      { type: "tool_use", id: "b", name: "Read" },
      "a string block",
      { type: "tool_use", id: "n", name: 7, input: {} },
      { type: "tool_result", tool_use_id: "a", content: "ok" },
    ]),
    turn("api-request-blob", "assistant", [{ type: "tool_use", id: "x", name: "Bash", input: { command: "a lookalike replays this" } }]),
  ];
  const rest = [
    "this line is not json {\n",
    "[1,2,3]\n",
    "   \n",
    turn("user", "user", "a string content"),
    JSON.stringify({ type: "assistant", message: { role: "assistant", content: { type: "tool_use", name: "NotAnArray" } } }) + "\n",
    turn("assistant", "assistant", [{ type: "tool_use", id: "c", name: "mcp__cm__search", input: deep }]),
  ];
  const later = turn("assistant", "assistant", [{ type: "tool_use", id: "d", name: "Write", input: { file_path: "/tmp/y" } }]);
  fs.writeFileSync(file, history + first.join("") + rest.join("") + later);

  const offset = bytes(history);
  const lastNewline = offset + bytes(...first, ...rest);
  const size = lastNewline + 10; // ten bytes into the Write line: the rest of it is in the file, past size
  const whole = { file, offset, size, window: 1 << 20 };
  const cut = { file, offset, size, window: bytes(...first) + 5 }; // five bytes into the line after the lookalike
  const wantWhole = { next: lastNewline, calls: [{ name: "Edit", input: edit }, { name: "Read" }, { name: "mcp__cm__search", input: deep }], skipped: false };
  const wantCut = { next: offset + bytes(...first), calls: [{ name: "Edit", input: edit }, { name: "Read" }], skipped: false };

  const wrong = [];
  for (const [label, job, want] of [["the whole window", whole, wantWhole], ["a window cut short of size", cut, wantCut]]) {
    const run = oneShot(job);
    if (run.fault) return broken(run.fault);
    if (run.code !== 0) { wrong.push("one-shot, " + label + ": exit " + run.code + " (" + run.stderr + ")"); continue; }
    if (!same(run.header, { engine: "transcript-engine", protocol: 1, verb: "tail" })) wrong.push("one-shot, " + label + ": header " + JSON.stringify(run.header));
    if (run.records.length !== 1 || !same(run.records[0], want)) wrong.push("one-shot, " + label + ": answered " + JSON.stringify(run.records) + " where " + JSON.stringify(want) + " was due");
  }
  const served = await serve([whole, cut]);
  if (served.fault) return broken(served.fault);
  if (!Array.isArray(served.header?.verbs) || !served.header.verbs.includes("tail")) wrong.push("serve's header lists verbs " + JSON.stringify(served.header?.verbs) + " (" + served.stderr + ")");
  const wantLines = [wantWhole, ["done", 1], wantCut, ["done", 2]];
  if (!same(served.lines, wantLines)) wrong.push("serve answered " + JSON.stringify(served.lines) + " where " + JSON.stringify(wantLines) + " was due");
  if (served.code !== 0) wrong.push("closing stdin ended serve " + (served.signal || "exit " + served.code));
  if (wrong.length) return broken(wrong.join("; "));
  return held("one-shot and serve both answered next " + lastNewline + " (the byte after the last newline before size " + size + ") with Edit, Read (no input), mcp__cm__search, skipped false; the window cut at " +
    cut.window + " bytes answered next " + wantCut.next + " with Edit, Read; the history's Glob, the lookalike's Bash, the non-string name, the non-array content and the Write past size were never handed");
});
