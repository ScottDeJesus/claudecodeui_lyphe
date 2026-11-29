// protects: rust/transcript-engine/src/serve.rs, rust/transcript-engine/src/main.rs, rust/transcript-engine/src/titles.rs, rust/transcript-engine/src/usage.rs, rust/transcript-engine/Cargo.toml
// writes: none
//
// The resident engine (rust-transcript-readers-rest, seam 1). transcript-engine serve writes its header line
// {"engine","protocol":1,"verb":"serve","version":<the crate's>,"verbs":[...]} and flushes it, then answers each
// stdin request in arrival order: exactly the records the one-shot verb writes after its header, then one control
// line, flushed, ["done",id] or ["refused",id,2|3,reason] (2 the job, an unknown verb and search included; 3 the
// file). stdin closing ends it with exit 0. One-shot runs keep the three-key header they wrote before serve.
// Runs the built binary (TRANSCRIPT_ENGINE_BIN when set, as the door reads it) over a transcript the case writes.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const WAIT_MS = 15000;
const HEADER_KEYS = ["engine", "protocol", "verb", "version", "verbs"];

/** Keys sorted at every depth: two records compare by content, never by key order. */
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

const parsed = (line) => { try { return JSON.parse(line); } catch { return undefined; } };

function split(text) {
  const lines = String(text ?? "").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

const lastLine = (text) => split(String(text ?? "").trim()).pop() ?? "";

function crateVersion() {
  const toml = fs.readFileSync(path.join(REPO, "rust/transcript-engine/Cargo.toml"), "utf8");
  return /^version\s*=\s*"([^"]+)"/m.exec(toml)?.[1] ?? null;
}

/** Lines of a stream as they arrive; next(ms) is the next line, null at its end, undefined when none came in time. */
function lineReader(stream) {
  let buffered = "";
  let ended = false;
  const lines = [];
  const waiters = [];
  const flush = () => {
    while (waiters.length && (lines.length || ended)) waiters.shift().take(lines.length ? lines.shift() : null);
  };
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    buffered += chunk;
    for (let at = buffered.indexOf("\n"); at >= 0; at = buffered.indexOf("\n")) {
      lines.push(buffered.slice(0, at));
      buffered = buffered.slice(at + 1);
    }
    flush();
  });
  stream.on("end", () => { ended = true; flush(); });
  return {
    next(ms) {
      return new Promise((resolve) => {
        const waiter = { take: (line) => { clearTimeout(timer); resolve(line); } };
        const timer = setTimeout(() => { waiters.splice(waiters.indexOf(waiter), 1); resolve(undefined); }, ms);
        waiters.push(waiter);
        flush();
      });
    },
  };
}

/** A one-shot run: its exit, its header and its records. */
function oneShot(args, input) {
  const out = spawnSync(ENGINE, args, { input, encoding: "utf8", timeout: 60000 });
  const lines = split(out.stdout);
  return { error: out.error, status: out.status, stderr: out.stderr, header: parsed(lines[0]), records: lines.slice(1).map(parsed) };
}

const usage = (n) => ({ input_tokens: n, cache_read_input_tokens: 100 * n, output_tokens: n + 7, service_tier: "standard" });

function transcript() {
  return [
    { type: "user", sessionId: "s1", uuid: "u1", message: { role: "user", content: "hello" } },
    { type: "custom-title", customTitle: "標題 ✨ é", sessionId: "s1" },
    { type: "assistant", isSidechain: false, uuid: "a1", message: { id: "msg_1", role: "assistant", content: [{ type: "text", text: "hi ü" }], usage: usage(1) } },
    { type: "ai-title", aiTitle: "An engine title", sessionId: "s1" },
    { type: "assistant", isSidechain: true, uuid: "a2", message: { id: "msg_2", role: "assistant", content: [], usage: usage(2) } },
    { type: "last-prompt", lastPrompt: "the last prompt ✓", sessionId: "s1" },
  ].map((row) => JSON.stringify(row)).join("\n") + "\n";
}

/** serve's stdout as its header line and one answer per control line: the records before it, and it. */
function answersOf(stdout) {
  const lines = split(stdout);
  const header = lines.shift();
  const answers = [];
  let records = [];
  for (const line of lines) {
    const value = parsed(line);
    if (Array.isArray(value)) {
      answers.push({ records, control: value });
      records = [];
    } else {
      records.push(value === undefined ? "unparseable " + line.slice(0, 80) : value);
    }
  }
  return { header, answers, trailing: records };
}

runCase(async (t) => {
  const version = crateVersion();
  const dir = await scratchDir(t, "engine-serve");
  const file = path.join(dir, "t1.jsonl");
  const missing = path.join(dir, "no-such.jsonl");
  fs.writeFileSync(file, transcript());
  const wrong = [];

  const titles = oneShot(["titles"], JSON.stringify({ files: [file, missing] }));
  if (titles.error) return broken("the engine " + ENGINE + " would not run (" + (titles.error.code || titles.error.message) + "): npm run build:engine builds it");
  const usageRun = oneShot(["usage", file]);
  for (const [verb, run] of [["titles", titles], ["usage", usageRun]]) {
    if (run.status !== 0) wrong.push("one-shot " + verb + " exited " + run.status + ": " + lastLine(run.stderr));
    if (canonical(run.header) !== canonical({ engine: "transcript-engine", protocol: 1, verb })) {
      wrong.push("one-shot " + verb + " wrote the header " + JSON.stringify(run.header) + ", not its three keys engine, protocol 1, verb");
    }
    if (run.records.length !== 2) wrong.push("one-shot " + verb + " wrote " + run.records.length + " records, not 2");
  }

  const requests = [
    { id: 1, verb: "titles", args: [], job: { files: [file, missing] } },
    { id: 2, verb: "usage", args: [file], job: null },
    { id: 3, verb: "nope", args: [], job: null },
    { id: 4, verb: "search", args: [], job: { files: [file], query: "hello" } },
    { id: 5, verb: "usage", args: [missing], job: null },
    "this line is not a request",
    { id: 7, verb: "titles", args: [], job: { files: "not a list" } },
    { id: 8, verb: "usage", args: [file], job: null },
  ];
  const want = [
    { control: ["done", 1], records: titles.records },
    { control: ["done", 2], records: usageRun.records },
    { control: ["refused", 3, 2] },
    { control: ["refused", 4, 2] },
    { control: ["refused", 5, 3] },
    { control: ["refused", null, 2] },
    { control: ["refused", 7, 2] },
    { control: ["done", 8], records: usageRun.records },
  ];
  const input = requests.map((request) => (typeof request === "string" ? request : JSON.stringify(request))).join("\n") + "\n";
  const served = spawnSync(ENGINE, ["serve"], { input, encoding: "utf8", timeout: 60000 });
  if (served.status !== 0) wrong.push("serve ended " + (served.signal || "exit " + served.status) + " when its stdin closed: " + lastLine(served.stderr));
  const { header, answers, trailing } = answersOf(served.stdout);
  const head = parsed(header);
  const isHeader = head && Object.keys(head).join(",") === HEADER_KEYS.join(",") && head.engine === "transcript-engine" &&
    head.protocol === 1 && head.verb === "serve" && head.version === version && Array.isArray(head.verbs) &&
    head.verbs.includes("usage") && head.verbs.includes("titles") && !head.verbs.includes("search");
  if (!isHeader) {
    wrong.push("serve's first line is " + String(header).slice(0, 200) + ", not {engine, protocol 1, verb serve, version " + version + ", verbs with usage and titles and no search} in that order");
  }
  if (trailing.length) wrong.push(trailing.length + " records after the last control line");
  if (answers.length !== want.length) {
    wrong.push(answers.length + " control lines for " + want.length + " requests: " + answers.map((answer) => JSON.stringify(answer.control)).join(" ").slice(0, 300));
  }
  for (let i = 0; i < Math.min(answers.length, want.length); i += 1) {
    const expected = want[i];
    const isRefusal = expected.control[0] === "refused";
    const control = answers[i].control;
    const shapeHeld = canonical(control.slice(0, expected.control.length)) === canonical(expected.control) &&
      control.length === (isRefusal ? 4 : 2) && (!isRefusal || (typeof control[3] === "string" && control[3].length > 0));
    if (!shapeHeld) wrong.push("request " + (i + 1) + " ended " + JSON.stringify(control).slice(0, 160) + ", not " + JSON.stringify(expected.control) + (isRefusal ? " and a reason" : ""));
    if (canonical(answers[i].records) !== canonical(expected.records ?? [])) {
      wrong.push("request " + (i + 1) + " wrote " + canonical(answers[i].records).slice(0, 160) + ", not the one-shot's " + canonical(expected.records ?? []).slice(0, 160));
    }
  }

  // Flushed: each answer arrives while stdin is still open.
  const child = spawn(ENGINE, ["serve"], { stdio: ["pipe", "pipe", "pipe"] });
  child.on("error", () => undefined);
  child.stdin.on("error", () => undefined);
  const reader = lineReader(child.stdout);
  const exited = new Promise((resolve) => child.on("close", (code, signal) => resolve({ code, signal })));
  const first = await reader.next(WAIT_MS);
  if (parsed(first)?.verb !== "serve") wrong.push("with stdin open, no serve header came within " + WAIT_MS + " ms: " + String(first).slice(0, 120));
  child.stdin.write(JSON.stringify({ id: 41, verb: "usage", args: [file], job: null }) + "\n");
  const seen = [];
  for (let line = await reader.next(WAIT_MS); typeof line === "string"; line = await reader.next(WAIT_MS)) {
    seen.push(parsed(line));
    if (Array.isArray(seen[seen.length - 1])) break;
  }
  if (canonical(seen) !== canonical([...usageRun.records, ["done", 41]])) {
    wrong.push("with stdin open, request 41 brought " + canonical(seen).slice(0, 200) + " within " + WAIT_MS + " ms, not its records and [\"done\",41]");
  }
  child.stdin.write(JSON.stringify({ id: 42, verb: "nope", args: [], job: null }) + "\n");
  const refusal = parsed(await reader.next(WAIT_MS));
  if (!Array.isArray(refusal) || refusal[0] !== "refused" || refusal[1] !== 42 || refusal[2] !== 2) {
    wrong.push("with stdin open, request 42 brought " + JSON.stringify(refusal) + ", not [\"refused\",42,2,…]");
  }
  child.stdin.end();
  const killer = setTimeout(() => child.kill("SIGKILL"), WAIT_MS);
  const end = await exited;
  clearTimeout(killer);
  if (end.code !== 0) wrong.push("closing stdin ended serve " + (end.signal || "exit " + end.code) + ", not exit 0");

  if (wrong.length) return broken(wrong.join("; "));
  return held("serve " + version + " wrote its five-key header, answered titles, usage and a repeat with the one-shot records and [\"done\",id], " +
    "refused an unknown verb, search, a non-request line and a malformed job with 2 and a missing file with 3, answered with stdin open, " +
    "and exited 0 at its close; one-shot headers keep three keys");
});
