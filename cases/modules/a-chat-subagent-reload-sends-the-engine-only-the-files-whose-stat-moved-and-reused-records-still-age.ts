// protects: server/modules/providers/list/claude/claude-sessions.provider.ts, server/modules/providers/list/claude/, server/modules/transcript-engine/index.ts
// writes: none
//
// Card b-157 c-2007 (a busy chat's history reload re-read all 848 subagent transcripts when one moved): readClaudeSubagentTranscripts keeps each
// file's engine record keyed on its stat and window, and sends the engine only files whose stat moved. This case reads four scratch transcripts
// four times through a tapped engine (a wrapper logging each request line): no change sends none, one grown file sends that file alone and its
// answer is fresh, and with Date.now six hours on a reused open agent reads inFlight false. Run with a signed-in page at 1440x900 and 390x844.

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

const SIX_HOURS = 6 * 3600 * 1000;

runCase(async (t: any) => {
  const tap = await tappedProvider(t);
  const wrong: string[] = [];
  const said: string[] = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const width = await page.evaluate(() => window.innerWidth);
    if (width !== size.viewport.width) wrong.push("the page opened " + width + " wide, not " + size.name);
    const at = (name: string) => path.join(tap.dir, size.name + "-" + name + ".jsonl");
    const settledA = put(at("settled-a"), closedRows("a"));
    const grows = put(at("grows"), openRows("g"));
    const settledC = put(at("settled-c"), closedRows("c"));
    const open = put(at("open"), openRows("o"));
    const files = [settledA, grows, settledC, open];
    const window = { from: "start", count: 200 };
    tap.sent();
    const first = await tap.read(files, window);
    const firstSent = tap.sent();
    if (firstSent.length !== files.length) throw new CannotRun("the tapped engine saw " + firstSent.length + " files on a first read of " + files.length + " — the door did not run the wrapper");
    if (!first[3]?.inFlight) wrong.push(size.name + ": the open agent was not in flight on its first read");

    const second = await tap.read(files, window);
    const secondSent = tap.sent();
    if (secondSent.length) wrong.push(size.name + ": a reload with no file changed sent the engine " + names(secondSent) + ", not []");
    if (canonical(second) !== canonical(first)) wrong.push(size.name + ": the unchanged reload answered differently from the first read");

    fs.appendFileSync(grows, JSON.stringify({ type: "assistant", uuid: "g2", timestamp: T(5), message: { id: "gm2", role: "assistant", model: "claude-a", stop_reason: "end_turn", content: [{ type: "text", text: "done g" }] } }) + "\n");
    const third = await tap.read(files, window);
    const thirdSent = tap.sent();
    if (canonical(thirdSent) !== canonical([grows])) wrong.push(size.name + ": after one file grew the engine was sent " + names(thirdSent) + ", not [" + path.basename(grows) + "]");
    if (third[1]?.total !== 2 || third[1]?.finishedAt !== T(5) || third[1]?.inFlight !== false) wrong.push(size.name + ": the grown file answered total " + third[1]?.total + ", finishedAt " + third[1]?.finishedAt + ", inFlight " + third[1]?.inFlight + ", not 2, " + T(5) + ", false");
    for (const index of [0, 2, 3]) {
      if (canonical(third[index]) !== canonical(first[index])) wrong.push(size.name + ": " + path.basename(files[index]) + " answered differently after another file grew");
    }

    const realNow = Date.now;
    Date.now = () => realNow() + SIX_HOURS;
    let fourth: any;
    let fourthSent: string[];
    try { fourth = await tap.read(files, window); fourthSent = tap.sent(); } finally { Date.now = realNow; }
    if (fourthSent.length) wrong.push(size.name + ": a reload six hours on with no file changed sent the engine " + names(fourthSent));
    if (fourth[3]?.inFlight !== false) wrong.push(size.name + ": six hours on the open agent's answer still reads inFlight " + fourth[3]?.inFlight);
    if (canonical(fourth[3]?.activity) !== canonical(first[3]?.activity)) wrong.push(size.name + ": six hours on the open agent's activity changed");
    said.push(size.name + ": sent " + firstSent.length + "/" + secondSent.length + "/" + thirdSent.length + "/" + fourthSent.length + " files over four reads");
  }
  if (wrong.length) return broken(wrong.slice(0, 5).join(" | ").slice(0, 600));
  return held("a reload sends the engine only the file whose stat moved, answers as a fresh read and ages a reused open agent out of flight; " + said.join("; "));
});
