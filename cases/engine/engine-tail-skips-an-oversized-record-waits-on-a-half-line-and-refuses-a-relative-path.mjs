// protects: rust/transcript-engine/src/tail.rs, rust/transcript-engine/src/lines.rs, rust/transcript-engine/src/main.rs, rust/transcript-engine/src/serve.rs
// writes: none
//
// The live tail's edges (rust-transcript-readers-rest, seam 5). A window with no newline that stopped short of size is a
// record longer than the window: tail walks forward a window at a time, keeping nothing, to the first newline, and answers
// next = the byte after it (or size when there is none before size, never past it), skipped true, no calls. A window with no
// newline that reached size is a half-flushed line: next stays at offset, no calls, skipped false. A path that is not
// absolute refuses the job, exit 2 one-shot and ["refused",id,2,…] over serve; a file that cannot be read answers one
// {"error"} record, which serve ends ["done",id].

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
  const dir = await scratchDir(t, "engine-tail-edges");
  const writeInput = { file_path: "/tmp/y", content: "z" };
  const write = turn("assistant", "assistant", [{ type: "tool_use", id: "w", name: "Write", input: writeInput }]);
  const long = turn("assistant", "assistant", [{ type: "tool_use", id: "h", name: "Hidden", input: { text: "x".repeat(1000) } }]);
  const oversized = path.join(dir, "oversized.jsonl");
  fs.writeFileSync(oversized, long + write);
  const endless = path.join(dir, "endless.jsonl");
  fs.writeFileSync(endless, "y".repeat(1000));
  const partial = '{"type":"assistant","message":{"role":"ass';
  const half = path.join(dir, "half.jsonl");
  fs.writeFileSync(half, write + partial);
  const total = bytes(long, write);

  const table = [
    ["a record ten windows long", { file: oversized, offset: 0, size: total, window: 100 }, { next: bytes(long), calls: [], skipped: true }],
    ["the line after it", { file: oversized, offset: bytes(long), size: total, window: 4096 }, { next: total, calls: [{ name: "Write", input: writeInput }], skipped: false }],
    ["a long record whose newline lies past size", { file: oversized, offset: 0, size: 500, window: 100 }, { next: 500, calls: [], skipped: true }],
    ["a file with no newline at all", { file: endless, offset: 0, size: 1000, window: 100 }, { next: 1000, calls: [], skipped: true }],
    ["a half-flushed last line", { file: half, offset: bytes(write), size: bytes(write, partial), window: 4096 }, { next: bytes(write), calls: [], skipped: false }],
    ["the complete line before the half one", { file: half, offset: 0, size: bytes(write, partial), window: 4096 }, { next: bytes(write), calls: [{ name: "Write", input: writeInput }], skipped: false }],
    ["a file that cannot be read", { file: path.join(dir, "missing.jsonl"), offset: 0, size: 10, window: 100 }, "error"],
  ];
  const relative = { file: "relative/s1.jsonl", offset: 0, size: 10, window: 100 };
  const judged = (record, want) => (want === "error" ? typeof record?.error === "string" && !("next" in record) : same(record, want));

  const wrong = [];
  for (const [label, job, want] of table) {
    const run = oneShot(job);
    if (run.fault) return broken(run.fault);
    if (run.records.length !== 1 || !judged(run.records[0], want)) wrong.push("one-shot, " + label + ": exit " + run.code + ", answered " + JSON.stringify(run.records) + " where " + JSON.stringify(want) + " was due (" + run.stderr + ")");
  }
  const refusedRun = oneShot(relative);
  if (refusedRun.code !== 2 || refusedRun.records.length !== 0) wrong.push("one-shot, a relative path: exit " + refusedRun.code + " with " + JSON.stringify(refusedRun.records) + ", where exit 2 and no record were due");

  const jobs = [...table.map(([, job]) => job), relative];
  const served = await serve(jobs);
  if (served.fault) return broken(served.fault);
  let at = 0;
  const nextLine = () => served.lines[at++];
  table.forEach(([label, , want], index) => {
    const record = nextLine();
    const control = nextLine();
    if (!judged(record, want)) wrong.push("serve, " + label + ": answered " + JSON.stringify(record));
    if (!same(control, ["done", index + 1])) wrong.push("serve, " + label + ": ended " + JSON.stringify(control));
  });
  const refusal = nextLine();
  if (!(Array.isArray(refusal) && refusal[0] === "refused" && refusal[1] === jobs.length && refusal[2] === 2 && typeof refusal[3] === "string")) {
    wrong.push("serve, a relative path: answered " + JSON.stringify(refusal) + " where [\"refused\"," + jobs.length + ",2,…] was due");
  }
  if (at < served.lines.length) wrong.push("serve wrote " + (served.lines.length - at) + " more lines: " + JSON.stringify(served.lines.slice(at)).slice(0, 200));
  if (served.code !== 0) wrong.push("closing stdin ended serve " + (served.signal || "exit " + served.code));
  if (wrong.length) return broken(wrong.join("; "));
  return held("a " + bytes(long) + "-byte record read by 100-byte windows was skipped to next " + bytes(long) + ", and cut by size 500 to next 500; a file with no newline to size 1000 to next 1000; each skipped true with no calls; " +
    "a half-flushed line left next at " + bytes(write) + "; the relative path exited 2 and was refused 2 over serve; the missing file answered one error record, done over serve");
});
