// protects: server/modules/providers/list/claude/claude-sessions.provider.ts, server/modules/transcript-engine/index.ts, server/modules/transcript-engine/transcript-engine.types.ts, rust/transcript-engine/src/subagents.rs, rust/transcript-engine/src/subagents/
// writes: none
//
// readClaudeSubagentTranscripts (rust-transcript-readers-rest, SEAM 3, the provider's side): one result per file, index-aligned; activity is
// the engine's window and total its whole count; model is the last model isPlaceholderModel does not reject; usage is today's sum
// (output summed over distinct message ids, the last usage's context, one request per id); closed is end_turn/stop_sequence/max_tokens;
// inFlight is not closed, not interrupted and written under IN_FLIGHT_BELIEVED_FOR_MS ago (a missing file is age zero); finishedAt is the
// last timestamp when closed or interrupted; an unreadable file is one console.warn naming it and no activity. Scratch transcripts only.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const STALE_MS = 5 * 3600 * 1000;
const T = (n: number) => "2026-11-28T10:00:0" + n + ".000Z";

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

runCase(async (t: any) => {
  const provider: any = await import(path.join(REPO, "server/modules/providers/list/claude/claude-sessions.provider.ts"));
  const readAll = provider.readClaudeSubagentTranscripts;
  if (typeof readAll !== "function") {
    return broken("claude-sessions.provider.ts exports no readClaudeSubagentTranscripts (its Subagent exports: " + Object.keys(provider).filter((key) => /Subagent/.test(key)).join(", ") + ")");
  }
  const dir = await scratchDir(t, "subagent-reader");
  const put = (name: string, rows: any[]) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
    return file;
  };
  const u1 = { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 5 };
  const u1b = { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 8 };
  const u2 = { input_tokens: 20, cache_read_input_tokens: 100, output_tokens: 2 };
  const closed = put("closed.jsonl", [
    { type: "assistant", uuid: "a", timestamp: T(1), message: { id: "m1", role: "assistant", model: "claude-a", stop_reason: "tool_use", usage: u1, content: [{ type: "text", text: "one" }] } },
    { type: "assistant", uuid: "b", timestamp: T(2), message: { id: "m1", role: "assistant", model: "claude-a", stop_reason: "tool_use", usage: u1b, content: [{ type: "text", text: "one more" }] } },
    { type: "assistant", uuid: "c", timestamp: T(3), message: { id: "m2", role: "assistant", model: "<synthetic>", stop_reason: "end_turn", usage: u2, content: [{ type: "text", text: "two" }] } },
  ]);
  const gone = path.join(dir, "gone.jsonl");
  const openRows = [{ type: "assistant", timestamp: T(4), message: { role: "assistant", model: "claude-b", stop_reason: "tool_use", content: [{ type: "tool_use", id: "x1", name: "Bash", input: { command: "sleep 1" } }] } }];
  const open = put("open.jsonl", openRows);
  const stale = put("stale.jsonl", openRows);
  const old = (Date.now() - STALE_MS) / 1000;
  fs.utimesSync(stale, old, old);
  const stopped = put("stopped.jsonl", [
    { type: "assistant", timestamp: T(5), message: { role: "assistant", model: "claude-b", stop_reason: "tool_use", content: [{ type: "tool_use", id: "x2", name: "Bash", input: {} }] } },
    { type: "user", timestamp: T(6), message: { role: "user", content: [{ type: "text", text: "[Request interrupted by user for tool use]" }] } },
  ]);
  const failed = put("failed.jsonl", [
    { type: "assistant", isApiErrorMessage: true, timestamp: T(7), message: { role: "assistant", model: "<synthetic>", stop_reason: "stop_sequence", content: [{ type: "text", text: "API Error: 500" }] } },
  ]);
  const files = [closed, gone, open, stale, stopped, failed];

  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (...parts: any[]) => { warned.push(parts.map(String).join(" ")); };
  let results: any;
  let empty: any;
  try {
    results = await readAll(files, { from: "end", count: 1 });
    empty = await readAll([], { from: "start", count: 5 });
  } catch (error: any) {
    console.warn = warn;
    return broken("readClaudeSubagentTranscripts threw " + (error?.code ? error.code + " " : "") + String(error?.message ?? error).slice(0, 300));
  }
  console.warn = warn;
  if (!Array.isArray(results) || results.length !== files.length) return broken("it answered " + JSON.stringify(results).slice(0, 200) + " for " + files.length + " files");

  const wrong: string[] = [];
  const expect = (label: string, actual: any, want: any) => {
    if (canonical(actual) !== canonical(want)) wrong.push(label + " is " + String(canonical(actual)).slice(0, 200) + ", not " + String(canonical(want)).slice(0, 200));
  };
  const [rc, rg, ro, rs, ri, rf] = results;
  expect("closed.activity", rc.activity, [{ kind: "text", content: "two", timestamp: T(3) }]);
  expect("closed.total", rc.total, 3);
  expect("closed.model", rc.model, "claude-a");
  const context = typeof provider.readClaudeMessageUsage === "function" ? provider.readClaudeMessageUsage(u2)?.contextTokens : undefined;
  if (!rc.usage || rc.usage.outputTokens !== 10 || rc.usage.requests !== 2 || (context !== undefined ? rc.usage.contextTokens !== context : !(rc.usage.contextTokens > 0))) {
    wrong.push("closed.usage is " + JSON.stringify(rc.usage) + ", not outputTokens 10 over requests 2 with the last usage's context" + (context !== undefined ? " " + context : ""));
  }
  expect("closed.inFlight", rc.inFlight, false);
  expect("closed.interrupted", rc.interrupted, false);
  expect("closed.failed", rc.failed, false);
  expect("closed.finishedAt", rc.finishedAt, T(3));

  expect("missing.activity", rg.activity, []);
  expect("missing.inFlight", rg.inFlight, true);
  expect("missing.interrupted", rg.interrupted, false);
  expect("missing.failed", rg.failed, false);
  expect("missing.model", rg.model, undefined);
  expect("missing.usage", rg.usage, undefined);
  expect("missing.finishedAt", rg.finishedAt, undefined);
  const naming = warned.filter((line) => line.includes(gone)).length;
  if (naming !== 1) wrong.push("the missing file drew " + naming + " console.warn lines naming it, not 1 (warned: " + JSON.stringify(warned).slice(0, 200) + ")");

  expect("open.activity", ro.activity, [{ kind: "tool", toolId: "x1", toolName: "Bash", toolInput: { command: "sleep 1" }, timestamp: T(4) }]);
  expect("open.total", ro.total, 1);
  expect("open.model", ro.model, "claude-b");
  expect("open.usage", ro.usage, undefined);
  expect("open.inFlight", ro.inFlight, true);
  expect("open.finishedAt", ro.finishedAt, undefined);

  expect("stale.inFlight", rs.inFlight, false);
  expect("stale.interrupted", rs.interrupted, false);
  expect("stale.finishedAt", rs.finishedAt, undefined);

  expect("interrupted.interrupted", ri.interrupted, true);
  expect("interrupted.inFlight", ri.inFlight, false);
  expect("interrupted.finishedAt", ri.finishedAt, T(6));
  expect("interrupted.total", ri.total, 1);

  expect("failed.failed", rf.failed, true);
  expect("failed.model", rf.model, undefined);
  expect("failed.inFlight", rf.inFlight, false);
  expect("failed.finishedAt", rf.finishedAt, T(7));

  expect("an empty list", empty, []);
  if (wrong.length) return broken(wrong.slice(0, 6).join(" | "));
  return held("six files answered index-aligned: the end-1 window and totals, the last real model past a <synthetic> one, usage 10 output over 2 message ids, " +
    "closed/open/5 h stale/interrupted/failed read as finished, in flight, not in flight, interrupted and failed with their finishedAt, the missing file one warn and no activity; [] for []");
});
