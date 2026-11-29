// protects: rust/transcript-engine/src/rows.rs, rust/transcript-engine/src/lines.rs, rust/transcript-engine/src/main.rs, rust/transcript-engine/src/serve.rs, rust/transcript-engine/src/search/claude_row.rs
// writes: none
//
// The history reader's line walk (rust-transcript-readers-rest, seam 4). transcript-engine rows, job {"file","session"},
// writes every kept row's line as written: kept when the line is an object, its sessionId is the job's session and it is
// not a turn lookalike (a user/assistant role on a row not typed user/assistant); a kept row whose string uuid was seen
// takes the earlier copy's place; a row with no string uuid always stands. Lines end at a newline only. A relative path
// refuses 2, an unreadable file 3, one-shot as exit codes and over serve as ["refused",id,code,reason].
// Runs the built binary (TRANSCRIPT_ENGINE_BIN when set, as the door reads it) over a transcript the case writes.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const S = "5e55a0aa-0000-4000-8000-00000000000a";
const row = (value) => JSON.stringify(value);

/** The history rule, from the sentence: an object line, the job's sessionId, no turn lookalike; a re-written string uuid in its first copy's place. Lines end at a newline only. */
function historyRule(bytes, session) {
  const kept = [];
  const slot = new Map();
  for (const line of bytes.toString("utf8").split("\n")) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (row === null || typeof row !== "object" || Array.isArray(row)) continue;
    if (row.sessionId !== session) continue;
    const role = row.message == null ? undefined : row.message.role;
    if ((role === "user" || role === "assistant") && row.type !== "user" && row.type !== "assistant") continue;
    const uuid = typeof row.uuid === "string" ? row.uuid : null;
    if (uuid !== null && slot.has(uuid)) kept[slot.get(uuid)] = row;
    else { if (uuid !== null) slot.set(uuid, kept.length); kept.push(row); }
  }
  return kept;
}

function transcript() {
  const parts = [];
  const add = (text) => parts.push(Buffer.isBuffer(text) ? text : Buffer.from(text, "utf8"));
  add("﻿" + row({ type: "user", sessionId: S, uuid: "B0", message: { role: "user", content: "behind a byte order mark" } }) + "\n");
  add(row({ type: "user", sessionId: S, uuid: "U1", parentUuid: null, message: { role: "user", content: "first prompt" } }) + "\n");
  add('{"type":"assistant","sessionId":"' + S + '","uuid":"A1","parentUuid":"U1","message":{"role":"assistant","content":[{"type":"text","text":"half an emoji \\ud83d here"}]}}\n');
  add(row({ type: "api-request-blob", sessionId: S, uuid: "U1", message: { role: "user", content: "first prompt" } }) + "\n");
  add(row({ type: "user", sessionId: "another-session", uuid: "A1", message: { role: "user", content: "foreign" } }) + "\n");
  add(row({ type: "summary", sessionId: S, summary: "no uuid" }) + "\n");
  add(row({ type: "user", sessionId: S, uuid: "U1", parentUuid: null, message: { role: "user", content: "first prompt" }, replayed: true }) + "\n");
  add('[1,2]\n"a string"\n42\nnull\n   \n\n');
  add('{"sessionId":"another-session","sessionId":"' + S + '","type":"system","uuid":"D1"}\n');
  add(row({ type: "system", sessionId: S, uuid: 7, content: "numeric uuid one" }) + "\n");
  add(row({ type: "system", sessionId: S, uuid: 7, content: "numeric uuid two" }) + "\n");
  add(row({ type: "user", sessionId: S, uuid: "N1", message: null }) + "\n");
  add("\t  " + row({ type: "user", sessionId: S, uuid: "W1", message: { role: "user", content: "indented" } }) + "\n");
  add(Buffer.concat([Buffer.from('{"type":"user","sessionId":"' + S + '","uuid":"X1","message":{"role":"user","content":"bad '), Buffer.from([0xff]), Buffer.from(' byte"}}\n')]));
  add('{"type":"assistant","sessionId":"' + S + '","uuid":"CR1",\r"message":{"role":"assistant","content":"a carriage return between tokens"}}\n');
  add(row({ type: "user", sessionId: S, uuid: "L1", message: { role: "user", content: "crlf ended" } }) + "\r\n");
  add('{"type":"user","sessionId":"' + S + '","uuid":"H1","message":{"role":"us\n');
  add(row({ type: "assistant", sessionId: S, uuid: "A1", parentUuid: "U1", message: { role: "assistant", content: [{ type: "text", text: "replayed answer" }] } }) + "\n");
  add(row({ type: "user", sessionId: S, uuid: "Z1", message: { role: "user", content: "last line, no newline" } }));
  return Buffer.concat(parts);
}

const lineList = (text) => text.split("\n").filter((line) => line.trim() !== "");
const parsed = (line) => { try { return JSON.parse(line); } catch { return undefined; } };
const canonicalAll = (records) => records.map((record) => JSON.stringify(record));
const lastLine = (text) => String(text || "").trim().split("\n").pop() || "";

function firstDifference(got, want) {
  const a = canonicalAll(got);
  const b = canonicalAll(want);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return "record " + i + " is " + (a[i] || "absent").slice(0, 140) + " where " + (b[i] || "nothing").slice(0, 140) + " was due";
  }
  return null;
}

function oneShot(job) {
  const run = spawnSync(ENGINE, ["rows"], { input: JSON.stringify(job), encoding: "utf8", timeout: 60000 });
  const lines = lineList(run.stdout || "");
  return { error: run.error, status: run.status, stderr: run.stderr, header: parsed(lines[0]), records: lines.slice(1).map(parsed) };
}

runCase(async (t) => {
  const dir = await scratchDir(t, "engine-rows");
  const file = path.join(dir, S + ".jsonl");
  const bytes = transcript();
  fs.writeFileSync(file, bytes);
  const want = historyRule(bytes, S);
  const wrong = [];

  const shot = oneShot({ file, session: S });
  if (shot.error) return broken("the engine " + ENGINE + " would not run (" + (shot.error.code || shot.error.message) + "): npm run build:engine builds it");
  if (shot.status !== 0) wrong.push("one-shot rows exited " + shot.status + ": " + lastLine(shot.stderr));
  if (JSON.stringify(shot.header) !== JSON.stringify({ engine: "transcript-engine", protocol: 1, verb: "rows" })) wrong.push("one-shot header " + JSON.stringify(shot.header));
  const shotDiff = firstDifference(shot.records, want);
  if (shotDiff) wrong.push("one-shot " + shotDiff);

  const relative = oneShot({ file: "relative/" + S + ".jsonl", session: S });
  if (relative.status !== 2) wrong.push("one-shot of a relative path exited " + relative.status + ", not 2");
  const missing = oneShot({ file: path.join(dir, "no-such.jsonl"), session: S });
  if (missing.status !== 3) wrong.push("one-shot of a missing file exited " + missing.status + ", not 3");

  const requests = [
    { id: 1, verb: "rows", args: [], job: { file, session: S } },
    { id: 2, verb: "rows", args: [], job: { file: "relative.jsonl", session: S } },
    { id: 3, verb: "rows", args: [], job: { file: path.join(dir, "no-such.jsonl"), session: S } },
    { id: 4, verb: "rows", args: [], job: { file, session: S } },
  ];
  const served = spawnSync(ENGINE, ["serve"], { input: requests.map((r) => JSON.stringify(r)).join("\n") + "\n", encoding: "utf8", timeout: 60000 });
  if (served.status !== 0) wrong.push("serve ended " + (served.signal || "exit " + served.status) + ": " + lastLine(served.stderr));
  const lines = lineList(served.stdout || "");
  const header = parsed(lines[0]);
  if (!header || !Array.isArray(header.verbs) || !header.verbs.includes("rows")) wrong.push("the serve header lists no rows verb: " + String(lines[0]).slice(0, 200));
  const answers = [];
  let pending = [];
  for (const line of lines.slice(1)) {
    if (line.startsWith("[")) { answers.push({ control: parsed(line), records: pending }); pending = []; }
    else pending.push(parsed(line));
  }
  const controlOf = (i) => JSON.stringify((answers[i] && answers[i].control || []).slice(0, 3));
  if (controlOf(0) !== JSON.stringify(["done", 1])) wrong.push("request 1 ended " + controlOf(0));
  else { const d = firstDifference(answers[0].records, want); if (d) wrong.push("serve " + d); }
  if (controlOf(1) !== JSON.stringify(["refused", 2, 2])) wrong.push("a relative path over serve ended " + controlOf(1) + ", not refused 2");
  if (controlOf(2) !== JSON.stringify(["refused", 3, 3])) wrong.push("a missing file over serve ended " + controlOf(2) + ", not refused 3");
  if (controlOf(3) !== JSON.stringify(["done", 4]) || firstDifference(answers[3].records, want)) wrong.push("a second rows request after two refusals did not answer the same records: " + controlOf(3));
  if (answers.length !== 4 || pending.length) wrong.push("serve wrote " + answers.length + " answers and " + pending.length + " trailing records for 4 requests");

  if (wrong.length) return broken(wrong.join("; "));
  return held("rows kept " + want.length + " rows (a replay in its first copy's place, a carriage return between tokens and an unterminated last line whole; " +
    "a lookalike, a foreign row, non-objects, a BOM line and a half-written line out), one-shot and over serve alike, and refused a relative path 2 and a missing file 3 both ways");
});
