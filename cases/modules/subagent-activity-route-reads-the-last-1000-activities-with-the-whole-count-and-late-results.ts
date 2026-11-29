// protects: server/modules/providers/list/claude/claude-transcript-activity.ts, server/modules/providers/list/claude/claude-sessions.provider.ts, rust/transcript-engine/src/subagents.rs, rust/transcript-engine/src/subagents/
// writes: none
//
// The subagent activity route's read (readTranscriptActivity): the last SUBAGENT_TRANSCRIPT_LIMIT (1000) activities of the transcript,
// a result written after its tool still attached when that tool is inside the window, total the whole count, inFlight and finishedAt
// by the agent's state; a missing file is not found. Kept through the move of the reader into the engine's subagents verb.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LIMIT = 1000;
const ROWS = 1205;
const LATE = 1100;
const AT = "2026-11-28T10:00:00.000Z";

runCase(async (t: any) => {
  const mod: any = await import(path.join(REPO, "server/modules/providers/list/claude/claude-transcript-activity.ts"));
  if (typeof mod.readTranscriptActivity !== "function") return broken("claude-transcript-activity.ts exports no readTranscriptActivity");
  if (mod.SUBAGENT_TRANSCRIPT_LIMIT !== LIMIT) return broken("SUBAGENT_TRANSCRIPT_LIMIT is " + mod.SUBAGENT_TRANSCRIPT_LIMIT + ", not " + LIMIT);
  const dir = await scratchDir(t, "subagent-activity-route");
  const rows: any[] = [];
  for (let k = 0; k < ROWS; k += 1) {
    const part = k === 10 ? { type: "tool_use", id: "early", name: "Grep", input: { pattern: "x" } }
      : k === LATE ? { type: "tool_use", id: "late", name: "Read", input: { file_path: "/late" } }
      : { type: "text", text: "a" + k };
    rows.push({ type: "assistant", uuid: "r" + k, timestamp: AT, message: { id: "m" + k, role: "assistant", model: "claude-c", stop_reason: "tool_use", content: [part] } });
  }
  rows.push({ type: "user", timestamp: AT, message: { role: "user", content: [
    { type: "tool_result", tool_use_id: "late", content: "late result" }, { type: "tool_result", tool_use_id: "early", content: "early result" }] } });
  const file = path.join(dir, "agent-big.jsonl");
  fs.writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n") + "\n");

  let result: any;
  let absent: any;
  try {
    result = await mod.readTranscriptActivity(file);
    absent = await mod.readTranscriptActivity(path.join(dir, "agent-gone.jsonl"));
  } catch (error: any) {
    return broken("readTranscriptActivity threw " + String(error?.message ?? error).slice(0, 300));
  }
  const wrong: string[] = [];
  const activity = Array.isArray(result?.activity) ? result.activity : [];
  if (result?.found !== true) wrong.push("found is " + JSON.stringify(result?.found));
  if (activity.length !== LIMIT) wrong.push(activity.length + " activities, not " + LIMIT);
  if (activity[0]?.content !== "a" + (ROWS - LIMIT)) wrong.push("the first is " + JSON.stringify(activity[0]).slice(0, 120) + ", not a" + (ROWS - LIMIT));
  if (activity[LIMIT - 1]?.content !== "a" + (ROWS - 1)) wrong.push("the last is " + JSON.stringify(activity[LIMIT - 1]).slice(0, 120) + ", not a" + (ROWS - 1));
  const late = activity[LATE - (ROWS - LIMIT)];
  if (late?.toolId !== "late" || late?.toolResult?.content !== "late result" || late?.toolResult?.isError !== false) {
    wrong.push("the tool at " + (LATE - (ROWS - LIMIT)) + " is " + JSON.stringify(late).slice(0, 200) + ", not the late Read with its result");
  }
  if (activity.some((entry: any) => entry?.toolId === "early")) wrong.push("the early tool, outside the window, is in it");
  if (result?.total !== ROWS) wrong.push("total is " + result?.total + ", not " + ROWS);
  if (result?.inFlight !== true) wrong.push("inFlight is " + result?.inFlight + " for a fresh agent whose last stop is tool_use");
  if (result?.finishedAt !== null) wrong.push("finishedAt is " + JSON.stringify(result?.finishedAt) + ", not null");
  if (absent?.found !== false) wrong.push("a missing file answered found=" + JSON.stringify(absent?.found));
  if (wrong.length) return broken(wrong.join(" | "));
  return held("the " + ROWS + "-activity transcript read as its last " + LIMIT + " (a" + (ROWS - LIMIT) + " … a" + (ROWS - 1) + ") with the late tool's result attached, total " + ROWS +
    ", in flight with no finishedAt; a missing file is not found");
});
