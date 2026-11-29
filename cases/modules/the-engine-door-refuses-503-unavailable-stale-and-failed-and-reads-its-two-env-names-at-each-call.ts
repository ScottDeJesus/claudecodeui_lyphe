// The engine's door (rust-transcript-engine, interface 3; its resident since rust-transcript-readers-rest, seam 2): it
// refuses with AppError 503 TRANSCRIPT_ENGINE_UNAVAILABLE (no binary) and TRANSCRIPT_ENGINE_STALE (a serve header of
// another protocol), both naming npm run build:engine, and TRANSCRIPT_ENGINE_FAILED (a resident that exits non-zero, or
// dies of a signal the door did not send, on the request's second send too) carrying the last stderr line; it reads
// TRANSCRIPT_ENGINE_BIN and TRANSCRIPT_ENGINE_THREADS at each call, a changed one starting a new resident; a change
// between ok and not ok logs one [transcript-engine] line and a repeated refusal logs none; and back on the built
// binary its status is ok with the version that binary's --version prints. The stand-ins are sh scripts in scratch that
// speak serve: one header line, then one request per stdin line.
//
// protects: server/modules/transcript-engine/, server/shared/utils.ts
// writes: none

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DOOR = path.join(REPO, "server/modules/transcript-engine/index.ts");
const BUILT = path.join(REPO, "rust/target/release/transcript-engine");
const SERVE_HEADER = (protocol: number) => '{"engine":"transcript-engine","protocol":' + protocol + ',"verb":"serve","version":"0.1.0","verbs":["usage","titles"]}';
const HEADER = SERVE_HEADER(1);
/** sh: the id of the request line the door wrote ({"id":n,...}). */
const READ_ID = "id=$(printf '%s' \"$line\" | sed 's/^{\"id\":\\([0-9]*\\).*/\\1/')";
const LAST_STDERR = "case-last-stderr-line-7f3";
const WORDS = "npm run build:engine";
const SETTLE_MS = 800; // a resident the door starts writes its header well inside this

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A stand-in resident: runs body as its serve. */
function standIn(dir: string, name: string, body: string): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, "#!/bin/sh\n" + body + "\n");
  fs.chmodSync(file, 0o755);
  return file;
}

async function refusalOf(call: () => Promise<unknown>): Promise<any> {
  try {
    await call();
    return null;
  } catch (error) {
    return error;
  }
}

runCase(async (t: any) => {
  if (!fs.existsSync(DOOR)) return broken("the door " + path.relative(REPO, DOOR) + " is not on disk");
  const builtVersion = spawnSync(BUILT, ["--version"], { encoding: "utf8", timeout: 30000 });
  const versionMatch = /^transcript-engine (\S+) protocol (\d+)$/.exec(String(builtVersion.stdout || "").trim());
  if (builtVersion.error || !versionMatch) return broken("no working engine at " + BUILT + ": " + WORDS + " builds it");
  const dir = await scratchDir(t, "engine-door");
  delete process.env.TRANSCRIPT_ENGINE_BIN;
  delete process.env.TRANSCRIPT_ENGINE_THREADS;

  const said: string[] = [];
  for (const level of ["log", "info", "warn", "error"] as const) {
    (console as any)[level] = (...parts: unknown[]) => {
      const line = parts.map(String).join(" ");
      if (line.includes("[transcript-engine]")) said.push(line);
      process.stderr.write(line + "\n");
    };
  }

  let door: any;
  try {
    door = await import(pathToFileURL(DOOR).href);
  } catch (error: any) {
    return broken("the door would not load: " + String(error?.message ?? error).split("\n")[0]);
  }
  const wrong: string[] = [];
  for (const name of ["readClaudeUsageRows", "readTitleRows", "openTranscriptSearch", "transcriptEngineStatus"]) {
    if (typeof door[name] !== "function") wrong.push("the door exports no function " + name);
  }
  if (door.TRANSCRIPT_ENGINE_PROTOCOL !== Number(versionMatch[2])) {
    wrong.push("TRANSCRIPT_ENGINE_PROTOCOL is " + door.TRANSCRIPT_ENGINE_PROTOCOL + " while the built engine prints protocol " + versionMatch[2]);
  }
  if (wrong.length) return broken(wrong.join("; "));

  const transcript = path.join(dir, "t.jsonl");
  const usage = { input_tokens: 5, output_tokens: 9, cache_read_input_tokens: 700 };
  fs.writeFileSync(transcript, [
    { type: "user", message: { role: "user", content: "q" } },
    { type: "assistant", isSidechain: false, message: { id: "m1", usage } },
    { type: "assistant", message: { id: "m2", usage: { ...usage, output_tokens: 3 } } },
  ].map((row) => JSON.stringify(row)).join("\n") + "\n");

  const readBuilt = async (label: string) => {
    delete process.env.TRANSCRIPT_ENGINE_BIN;
    const failed = await refusalOf(async () => {
      const rows = await door.readClaudeUsageRows(transcript);
      if (!Array.isArray(rows) || rows.length !== 2 || rows[0]?.message?.id !== "m1" || rows[1]?.message?.usage?.output_tokens !== 3) {
        throw new Error("the rows were " + JSON.stringify(rows).slice(0, 200));
      }
    });
    if (failed) wrong.push(label + ": the built engine's read " + (failed.code ? "was refused " + failed.code + ": " : "failed: ") + String(failed.message).slice(0, 200));
    await pause(SETTLE_MS);
  };
  const refuse = async (label: string, bin: string, code: string, needle: string) => {
    process.env.TRANSCRIPT_ENGINE_BIN = bin;
    const error = await refusalOf(() => door.readClaudeUsageRows(transcript));
    if (!error) {
      wrong.push(label + ": answered, not " + code);
      return;
    }
    if (error.statusCode !== 503 || error.code !== code) wrong.push(label + ": " + error.statusCode + " " + error.code + ", not 503 " + code);
    const carried = String(error.message) + " " + JSON.stringify(error.details ?? null);
    if (needle && !carried.includes(needle)) wrong.push(label + ": the refusal does not carry " + JSON.stringify(needle) + " (" + String(error.message).slice(0, 160) + ")");
  };
  const okStatus = (label: string) => {
    const status = door.transcriptEngineStatus();
    const want = { ok: true, version: versionMatch[1], protocol: Number(versionMatch[2]), error: null };
    if (JSON.stringify(status) !== JSON.stringify(want)) wrong.push(label + ": transcriptEngineStatus() is " + JSON.stringify(status) + ", not " + JSON.stringify(want));
  };

  await readBuilt("first call");
  okStatus("after the first call");
  const linesAt = () => said.length;
  let mark = linesAt();
  const missing = path.join(dir, "no-such-engine");
  await refuse("a missing binary", missing, "TRANSCRIPT_ENGINE_UNAVAILABLE", WORDS);
  await refuse("a missing binary again", missing, "TRANSCRIPT_ENGINE_UNAVAILABLE", WORDS);
  const downLines = linesAt() - mark;
  mark = linesAt();
  const stale = standIn(dir, "stale", "printf '%s\\n' '" + SERVE_HEADER(99) + "'");
  await refuse("a header of protocol 99", stale, "TRANSCRIPT_ENGINE_STALE", WORDS);
  await refuse("a header of protocol 99 again", stale, "TRANSCRIPT_ENGINE_STALE", WORDS);
  const staleLines = linesAt() - mark;
  mark = linesAt();
  await readBuilt("back on the built engine");
  const upLines = linesAt() - mark;
  okStatus("back on the built engine");
  if (downLines !== 1) wrong.push("ok to unavailable over two refusals logged " + downLines + " [transcript-engine] lines, not one");
  if (staleLines !== 0) wrong.push("two stale refusals while already not ok logged " + staleLines + " [transcript-engine] lines, not none");
  if (upLines !== 1) wrong.push("not ok back to ok logged " + upLines + " [transcript-engine] lines, not one");

  await refuse("an exit 4", standIn(dir, "failing", "printf '%s\\n' '" + HEADER + "'\nread -r line\necho 'case first stderr line' >&2\necho '" + LAST_STDERR + "' >&2\nexit 4"), "TRANSCRIPT_ENGINE_FAILED", LAST_STDERR);
  await refuse("a SIGKILL it did not send", standIn(dir, "killed", "printf '%s\\n' '" + HEADER + "'\nread -r line\nkill -KILL $"), "TRANSCRIPT_ENGINE_FAILED", "");

  const argsFile = path.join(dir, "args");
  const requestsFile = path.join(dir, "requests");
  process.env.TRANSCRIPT_ENGINE_BIN = standIn(dir, "recorder", "echo \"$*\" >> '" + argsFile + "'\nprintf '%s\\n' '" + HEADER + "'\n" +
    "while IFS= read -r line; do\n  printf '%s\\n' \"$line\" >> '" + requestsFile + "'\n  " + READ_ID + "\n  printf '[\"done\",%s]\\n' \"$id\"\ndone");
  process.env.TRANSCRIPT_ENGINE_THREADS = "3";
  const widened = await refusalOf(() => door.readClaudeUsageRows(transcript));
  delete process.env.TRANSCRIPT_ENGINE_THREADS;
  const narrowed = await refusalOf(() => door.readClaudeUsageRows(transcript));
  if (widened || narrowed) wrong.push("a stand-in writing the header and no records was refused: " + String((widened || narrowed).message).slice(0, 160));
  const calls = fs.existsSync(argsFile) ? fs.readFileSync(argsFile, "utf8").trim().split("\n") : [];
  if (calls.length !== 2) wrong.push("TRANSCRIPT_ENGINE_BIN set at the call, then THREADS changed, started the stand-in " + calls.length + " times, not twice");
  else {
    if (!/(^| )--threads 3 serve$/.test(calls[0])) wrong.push("with TRANSCRIPT_ENGINE_THREADS=3 the resident ran as: " + calls[0]);
    if (calls[1] !== "serve") wrong.push("with TRANSCRIPT_ENGINE_THREADS unset the resident ran as: " + calls[1]);
  }
  const requests = fs.existsSync(requestsFile) ? fs.readFileSync(requestsFile, "utf8").trim().split("\n").filter(Boolean) : [];
  const usageRequests = requests.filter((line) => {
    try {
      const request = JSON.parse(line);
      return request.verb === "usage" && JSON.stringify(request.args) === JSON.stringify([transcript]);
    } catch {
      return false;
    }
  });
  if (requests.length !== 2 || usageRequests.length !== 2) wrong.push("the stand-in residents were sent " + requests.length + " requests, " + usageRequests.length + " of them usage of the transcript, not 2 and 2");
  await readBuilt("last call");
  okStatus("after the last call");
  if (wrong.length) return broken(wrong.join("; "));
  return held("built engine read 2 rows; missing binary UNAVAILABLE and protocol 99 STALE naming " + WORDS + ", exit 4 FAILED with its last stderr line, a SIGKILL FAILED, all 503; " +
    "one [transcript-engine] line down and one back, none for a repeated refusal; --threads 3 passed to the resident only while set; status ok at version " + versionMatch[1]);
});
