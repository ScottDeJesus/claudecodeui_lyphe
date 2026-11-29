// protects: rust/transcript-engine/src/subagents.rs, rust/transcript-engine/src/subagents/, rust/transcript-engine/src/main.rs, rust/transcript-engine/src/serve.rs, rust/transcript-engine/src/lines.rs, rust/transcript-engine/src/search/claude_row.rs
// writes: none
//
// The engine's subagents verb (rust-transcript-readers-rest, SEAM 3). Job {"files":[abs paths],"window":{"from":"start"|"end","count":n}};
// one record per file in input order, {"i","activity","total","models","usages","stopReason","lastRecordAt","interrupted","failed","mtimeMs"}
// by the seam's row rules (turn lookalikes skipped; a tool result attaches to the latest tool of its id, before the window is cut),
// or {"i","error"} for a file that cannot be read; a path that is not absolute exits 2. A serve request answers the same records,
// a relative path there is ["refused",id,2,…], and serve's header lists the verb. Runs the built binary (TRANSCRIPT_ENGINE_BIN when
// set, as the door reads it) over transcripts the case writes.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const RUN_MS = 60000;
const COPIES = 40;
const WHOLE = { from: "start", count: 1000 };

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

const lastLine = (text) => String(text || "").trim().split("\n").pop();
const T = (n) => "2026-11-28T10:00:0" + n + ".000Z";
const jsonl = (rows) => rows.map((row) => (typeof row === "string" ? row : JSON.stringify(row))).join("\n") + "\n";
const engine = (args, stdin) => spawnSync(ENGINE, args, { input: stdin, encoding: "utf8", timeout: RUN_MS, maxBuffer: 64 * 1024 * 1024 });

/** Four agent transcripts, each with the record (less i and mtimeMs) the seam's rules give it. */
function fixtures() {
  const usage1 = { input_tokens: 5, cache_read_input_tokens: 40, output_tokens: 7 };
  const usage2 = { input_tokens: 1, output_tokens: 2 };
  const A = [
    { type: "user", timestamp: T(0), message: { role: "user", content: "go" } },
    { type: "progress", timestamp: "LOOKALIKE-TS", message: { role: "assistant", model: "lookalike-model", stop_reason: "lookalike", usage: { output_tokens: 99 }, content: [{ type: "text", text: "LOOKALIKE" }] } },
    { type: "assistant", uuid: "u1", timestamp: T(1), message: { id: "m1", role: "assistant", model: "claude-x", stop_reason: "tool_use", usage: usage1, content: [
      { type: "thinking", thinking: "  \n " }, { type: "thinking", thinking: "plan" }, { type: "text", text: "hello" },
      { type: "tool_use", id: "t1", name: "Read", input: { file_path: "/a" } }] } },
    { type: "assistant", uuid: "u2", timestamp: T(2), message: { role: "assistant", model: "claude-x", usage: usage2, content: [{ type: "tool_use", input: { x: 1 } }, { type: "text", text: "   " }] } },
    { type: "assistant", message: { role: "assistant", model: "claude-y", content: [] } },
    { type: "assistant", message: { role: "assistant", model: "claude-x", content: [] } },
    { type: "user", timestamp: T(3), message: { role: "user", content: [
      { type: "tool_result", tool_use_id: "t1", is_error: 1, content: [{ type: "text", text: "line1" }, { type: "image" }, { type: "text", text: "line3" }] },
      { type: "tool_result", tool_use_id: "nobody", content: "lost" }] } },
    "", "   ", "[1,2]", "{not json", "42",
    { type: "assistant", isApiErrorMessage: true, message: { role: "assistant", model: "<synthetic>", stop_reason: "end_turn", content: [{ type: "text", text: "API Error" }] } },
    { type: "system", timestamp: T(9) },
  ];
  const wantA = {
    activity: [
      { kind: "thinking", content: "plan", timestamp: T(1) },
      { kind: "text", content: "hello", timestamp: T(1) },
      { kind: "tool", toolId: "t1", toolName: "Read", toolInput: { file_path: "/a" }, timestamp: T(1), toolResult: { content: "line1\n\nline3", isError: true } },
      { kind: "tool", toolId: "", toolName: "Tool", toolInput: { x: 1 }, timestamp: T(2) },
      { kind: "text", content: "API Error" },
    ],
    total: 5, models: ["claude-x", "claude-y", "claude-x", "<synthetic>"], usages: [{ id: "m1", usage: usage1 }, { id: "u2", usage: usage2 }],
    stopReason: "end_turn", lastRecordAt: T(9), interrupted: false, failed: true,
  };
  const B = [
    { type: "assistant", timestamp: T(1), message: { id: "mb", role: "assistant", model: "m-1", stop_reason: "tool_use", content: [{ type: "tool_use", id: "dup", name: "First", input: {} }] } },
    { type: "assistant", timestamp: T(2), message: { id: "mb", role: "assistant", model: "m-1", stop_reason: "tool_use", usage: { output_tokens: 4 }, content: [{ type: "tool_use", id: "dup", name: "Second", input: { n: 2 } }] } },
    { type: "user", timestamp: T(3), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "dup", content: "done" }] } },
    { type: "user", timestamp: T(4), message: { role: "user", content: [{ type: "text", text: "[Request interrupted by user for tool use]" }] } },
  ];
  const wantB = {
    activity: [
      { kind: "tool", toolId: "dup", toolName: "First", toolInput: {}, timestamp: T(1) },
      { kind: "tool", toolId: "dup", toolName: "Second", toolInput: { n: 2 }, timestamp: T(2), toolResult: { content: "done", isError: false } },
    ],
    total: 2, models: ["m-1"], usages: [{ id: "mb", usage: { output_tokens: 4 } }], stopReason: "tool_use", lastRecordAt: T(4), interrupted: true, failed: false,
  };
  const C = [
    { type: "user", message: { role: "user", content: [{ type: "text", text: "[Request interrupted by user]" }] } },
    { type: "assistant", message: { role: "assistant", stop_reason: "max_tokens", usage: { output_tokens: 3 }, content: [
      { type: "tool_use", id: "t2", name: "Bash", input: { command: "ls" } }, { type: "tool_use", id: "t3", name: "Grep" }, { type: "tool_use", id: "t4", name: "Glob", input: null }] } },
    { type: "user", message: { role: "user", content: [
      { type: "tool_result", tool_use_id: "t2", content: { a: 1 }, is_error: "" },
      { type: "tool_result", tool_use_id: "t3", is_error: "yes" },
      { type: "tool_result", tool_use_id: "t4", content: [{ text: "x" }, { type: "image" }, { text: "" }], is_error: 0 }] } },
    { type: "attachment", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t2", content: "OVERWRITE" }] } },
  ];
  const wantC = {
    activity: [
      { kind: "tool", toolId: "t2", toolName: "Bash", toolInput: { command: "ls" }, toolResult: { content: "{\"a\":1}", isError: false } },
      { kind: "tool", toolId: "t3", toolName: "Grep", toolResult: { isError: true } },
      { kind: "tool", toolId: "t4", toolName: "Glob", toolInput: null, toolResult: { content: "x\n\n", isError: false } },
    ],
    total: 3, models: [], usages: [{ id: "", usage: { output_tokens: 3 } }], stopReason: "max_tokens", interrupted: false, failed: false,
  };
  const wantE = { activity: [], total: 0, models: [], usages: [], interrupted: false, failed: false };
  return { A: { rows: A, want: wantA }, B: { rows: B, want: wantB }, C: { rows: C, want: wantC }, E: { rows: null, want: wantE } };
}

/** The one-shot run's records after its header, or a string saying what was wrong. */
function oneShot(args, job) {
  const run = engine([...args, "subagents"], JSON.stringify(job));
  if (run.error || run.status !== 0) return "exited " + (run.status ?? run.signal ?? run.error?.code) + " " + lastLine(run.stderr);
  const lines = run.stdout.split("\n").filter((line) => line !== "");
  let header;
  try { header = JSON.parse(lines[0]); } catch { return "the first line " + JSON.stringify(String(lines[0]).slice(0, 120)) + " does not parse"; }
  if (header.engine !== "transcript-engine" || header.verb !== "subagents") return "the first line is " + String(lines[0]).slice(0, 120) + ", not the subagents header";
  try { return lines.slice(1).map((line) => JSON.parse(line)); } catch { return "a record does not parse"; }
}

function judgeRecord(label, record, index, file, want, wrong) {
  if (!record || record.i !== index) { wrong.push(label + ": record " + index + " carries i=" + JSON.stringify(record && record.i)); return; }
  if (want === "error") {
    if (Object.keys(record).sort().join(",") !== "error,i" || typeof record.error !== "string" || !record.error) {
      wrong.push(label + ": file " + index + " (" + path.basename(file) + ") is " + JSON.stringify(record).slice(0, 160) + ", not {i,error}");
    }
    return;
  }
  const { i, mtimeMs, ...rest } = record;
  const stat = fs.statSync(file).mtimeMs;
  if (typeof mtimeMs !== "number" || Math.abs(mtimeMs - stat) > 1000) wrong.push(label + ": file " + index + " mtimeMs " + JSON.stringify(mtimeMs) + " is not the file's " + stat);
  if (canonical(rest) !== canonical(want)) {
    const keys = Object.keys({ ...rest, ...want }).filter((key) => canonical(rest[key]) !== canonical(want[key]));
    wrong.push(label + ": file " + index + " (" + path.basename(file) + ") differs in " +
      keys.map((key) => key + "=" + String(canonical(rest[key])).slice(0, 200) + " (want " + String(canonical(want[key])).slice(0, 200) + ")").join("; "));
  }
}

runCase(async (t) => {
  if (!fs.existsSync(ENGINE)) return broken("no engine at " + ENGINE + ": npm run build:engine builds it");
  const dir = await scratchDir(t, "engine-subagents");
  const fx = fixtures();
  const file = {};
  for (const name of Object.keys(fx)) {
    file[name] = path.join(dir, name + ".jsonl");
    fs.writeFileSync(file[name], fx[name].rows ? jsonl(fx[name].rows) : "");
  }
  const missing = path.join(dir, "no-such.jsonl");
  const wrong = [];

  const files = [file.A, missing, file.B, file.C, file.E, dir, file.A];
  const wants = [fx.A.want, "error", fx.B.want, fx.C.want, fx.E.want, "error", fx.A.want];
  for (const args of [[], ["--threads", "2"]]) {
    const label = (args.join(" ") + " subagents").trim();
    const records = oneShot(args, { files, window: WHOLE });
    if (typeof records === "string") { wrong.push(label + ": " + records); continue; }
    if (records.length !== files.length) wrong.push(label + ": " + records.length + " records for " + files.length + " files");
    files.forEach((f, k) => judgeRecord(label, records[k], k, f, wants[k], wrong));
  }
  if (wrong.length) return broken(wrong.slice(0, 4).join(" | "));

  const windowed = (label, f, window, want, total) => {
    const records = oneShot([], { files: [f], window });
    if (typeof records === "string") { wrong.push(label + ": " + records); return; }
    const record = records[0] || {};
    if (record.total !== total || canonical(record.activity) !== canonical(want)) {
      wrong.push(label + ": total " + record.total + " activity " + String(canonical(record.activity)).slice(0, 240) + ", not total " + total + " " + canonical(want).slice(0, 240));
    }
  };
  const a = fx.A.want.activity;
  windowed("A from start 2", file.A, { from: "start", count: 2 }, a.slice(0, 2), 5);
  windowed("A from end 3", file.A, { from: "end", count: 3 }, a.slice(-3), 5);
  windowed("B from end 1", file.B, { from: "end", count: 1 }, fx.B.want.activity.slice(-1), 2);

  const many = [];
  const manyWants = [];
  for (let k = 0; k < COPIES; k += 1) {
    const source = k % 2 ? "C" : "B";
    const f = path.join(dir, "copy-" + k + ".jsonl");
    fs.copyFileSync(file[source], f);
    many.push(f);
    manyWants.push(fx[source].want);
  }
  const manyRecords = oneShot(["--threads", "4"], { files: many, window: WHOLE });
  if (typeof manyRecords === "string") wrong.push("--threads 4 over " + COPIES + " copies: " + manyRecords);
  else if (manyRecords.length !== COPIES) wrong.push("--threads 4: " + manyRecords.length + " records for " + COPIES + " files");
  else many.forEach((f, k) => judgeRecord("--threads 4 copy", manyRecords[k], k, f, manyWants[k], wrong));

  for (const [label, job] of [["a relative path", JSON.stringify({ files: ["rel/agent.jsonl"], window: WHOLE })], ["a job that is not JSON", "not json"]]) {
    const run = engine(["subagents"], job);
    if (run.status !== 2) wrong.push(label + ": exit " + (run.status ?? run.signal) + " " + JSON.stringify(lastLine(run.stderr)) + ", not 2");
  }

  const direct = oneShot([], { files: [file.A, missing], window: WHOLE });
  const served = engine(["serve"], [
    JSON.stringify({ id: 7, verb: "subagents", args: [], job: { files: [file.A, missing], window: WHOLE } }),
    JSON.stringify({ id: 8, verb: "subagents", args: [], job: { files: ["rel/agent.jsonl"], window: WHOLE } }),
  ].join("\n") + "\n");
  if (served.error || served.status !== 0) wrong.push("serve: exited " + (served.status ?? served.signal ?? served.error?.code) + " " + lastLine(served.stderr));
  else {
    const lines = served.stdout.split("\n").filter((line) => line !== "").map((line) => { try { return JSON.parse(line); } catch { return line; } });
    const header = lines[0] || {};
    if (!Array.isArray(header.verbs) || !header.verbs.includes("subagents")) wrong.push("serve's header lists verbs " + JSON.stringify(header.verbs) + ", without subagents");
    else if (lines.length !== 5 || typeof direct === "string" || canonical(lines.slice(1, 3)) !== canonical(direct) || canonical(lines[3]) !== canonical(["done", 7]) ||
      !Array.isArray(lines[4]) || lines[4][0] !== "refused" || lines[4][1] !== 8 || lines[4][2] !== 2) {
      wrong.push("serve answered " + JSON.stringify(lines.slice(1)).slice(0, 300) + ", not the one-shot's two records, [\"done\",7] and [\"refused\",8,2,…]");
    }
  }

  if (wrong.length) return broken(wrong.slice(0, 5).join(" | "));
  return held("subagents wrote one record per file in input order for 7 paths (twice, the same with --threads 2): every field by the seam's rules over 4 transcripts " +
    "(lookalikes skipped, results on the latest tool of their id, three result shapes), {i,error} for a missing file and a directory; the start and end windows cut after results; " +
    COPIES + " files under --threads 4 in order; a relative path and a bad job exit 2; serve lists the verb, answers the same records, done, and refuses a relative path with 2");
});
