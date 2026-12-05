// protects: server/modules/providers/list/claude/claude-sessions.provider.ts, server/modules/providers/list/claude/, server/modules/transcript-engine/index.ts
// writes: none
//
// Card b-157 c-2007: the per-file subagent memo stores no {error} record (an unreadable path is asked of the engine on every read) and keys
// the window, so the activity widget's end window is read once on its own and then reused. Scratch transcripts through a tapped engine (a
// wrapper logging each request line), with a signed-in page at 1440x900 and 390x844.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase, CannotRun } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const REAL = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];
const T = (n: number) => "2026-12-04T10:00:0" + n + ".000Z";

function canonical(value: any): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

/** The engine, behind a wrapper that copies every request line the door sends it into a log, so the case reads which files each subagents call carried. */
async function tappedProvider(t: any) {
  if (!fs.existsSync(REAL)) throw new CannotRun("no transcript-engine binary at " + REAL);
  const dir = await scratchDir(t, "subagent-memo-tap");
  const log = path.join(dir, "requests.log");
  const wrapper = path.join(dir, "engine-tap.sh");
  // Each request line is appended to the log BEFORE it is passed on, so the log holds it by the time the engine answers (tee wrote the pipe first and lost the race to a fast {error} answer).
  fs.writeFileSync(wrapper, ["#!/bin/bash", "while IFS= read -r line; do printf '%s\\n' \"$line\" >> " + JSON.stringify(log) + "; printf '%s\\n' \"$line\"; done | " + JSON.stringify(REAL) + " \"$@\"", ""].join("\n"));
  fs.chmodSync(wrapper, 0o755);
  process.env.TRANSCRIPT_ENGINE_BIN = wrapper;
  const provider: any = await import(path.join(REPO, "server/modules/providers/list/claude/claude-sessions.provider.ts"));
  if (typeof provider.readClaudeSubagentTranscripts !== "function") throw new CannotRun("claude-sessions.provider.ts exports no readClaudeSubagentTranscripts");
  let offset = 0;
  const sent = () => {
    const text = fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
    const fresh = text.slice(offset);
    offset = text.length;
    const files: string[] = [];
    for (const line of fresh.split("\n")) {
      if (!line.trim()) continue;
      let request: any;
      try { request = JSON.parse(line); } catch { continue; }
      if (request.verb !== "subagents") continue;
      for (const file of request.job?.files ?? []) files.push(file);
    }
    return files;
  };
  const read = async (files: string[], window: any) => {
    const warn = console.warn;
    console.warn = () => {};
    try { return await provider.readClaudeSubagentTranscripts(files, window); } finally { console.warn = warn; }
  };
  return { read, sent, dir };
}

const put = (file: string, rows: any[]) => { fs.writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n") + "\n"); return file; };
const closedRows = (tag: string) => [
  { type: "assistant", uuid: tag + "1", timestamp: T(1), message: { id: tag + "m1", role: "assistant", model: "claude-a", stop_reason: "end_turn", content: [{ type: "text", text: "answer " + tag }] } },
];
const openRows = (tag: string) => [
  { type: "assistant", uuid: tag + "1", timestamp: T(2), message: { id: tag + "m1", role: "assistant", model: "claude-b", stop_reason: "tool_use", content: [{ type: "tool_use", id: tag + "x", name: "Bash", input: { command: "sleep 1" } }] } },
];
const names = (files: string[]) => "[" + files.map((file) => path.basename(file)).join(", ") + "]";

runCase(async (t: any) => {
  const tap = await tappedProvider(t);
  const wrong: string[] = [];
  const said: string[] = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const width = await page.evaluate(() => window.innerWidth);
    if (width !== size.viewport.width) wrong.push("the page opened " + width + " wide, not " + size.name);
    const readable = put(path.join(tap.dir, size.name + "-readable.jsonl"), closedRows("r"));
    const missing = path.join(tap.dir, size.name + "-missing.jsonl");
    const start = { from: "start", count: 200 };
    const end = { from: "end", count: 1 };
    tap.sent();
    const first = await tap.read([readable, missing], start);
    const firstSent = tap.sent();
    if (firstSent.length !== 2) throw new CannotRun("the tapped engine saw " + firstSent.length + " files on a first read of 2 — the door did not run the wrapper");
    const second = await tap.read([readable, missing], start);
    const secondSent = tap.sent();
    if (canonical(secondSent) !== canonical([missing])) wrong.push(size.name + ": the second start read sent the engine " + names(secondSent) + ", not [" + path.basename(missing) + "]");
    if (!Array.isArray(second) || second.length !== 2 || canonical(second[0]) !== canonical(first[0]) || canonical(second[1]?.activity) !== "[]") wrong.push(size.name + ": the second start read did not answer the readable file as before and the missing one empty, in order");
    const third = await tap.read([readable], end);
    const thirdSent = tap.sent();
    if (canonical(thirdSent) !== canonical([readable])) wrong.push(size.name + ": the first end-window read sent the engine " + names(thirdSent) + ", not [" + path.basename(readable) + "]");
    const fourth = await tap.read([readable], end);
    const fourthSent = tap.sent();
    if (fourthSent.length) wrong.push(size.name + ": the second end-window read sent the engine " + names(fourthSent) + ", not []");
    if (canonical(fourth) !== canonical(third) || third?.[0]?.total !== 1) wrong.push(size.name + ": the end-window reads answered " + canonical(third).slice(0, 120) + " then " + canonical(fourth).slice(0, 120));
    said.push(size.name + ": sent " + firstSent.length + "/" + secondSent.length + "/" + thirdSent.length + "/" + fourthSent.length + " files over four reads");
  }
  if (wrong.length) return broken(wrong.slice(0, 5).join(" | ").slice(0, 600));
  return held("an unreadable path is asked of the engine again, the end window is its own key read once and then reused; " + said.join("; "));
});
