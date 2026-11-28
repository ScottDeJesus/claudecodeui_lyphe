// protects: server/modules/transcript-engine/engine-resident.ts, server/modules/transcript-engine/index.ts, server/modules/transcript-engine/engine-status.ts, server/modules/transcript-engine/engine-process.ts
// writes: none
//
// The door's resident under change (rust-transcript-readers-rest, seam 2). The launch key is read before every call:
// a rebuilt binary (its mtime) and a new TRANSCRIPT_ENGINE_THREADS each get one new resident and the old one exits; a
// resident that dies (SIGKILL) sets the status not ok and the next call is answered by a fresh one. A request lost to
// two residents is TRANSCRIPT_ENGINE_FAILED with the last stderr line after exactly two sends; a binary that exits on
// serve, speaks another protocol, or does not list the verb is TRANSCRIPT_ENGINE_STALE naming npm run build:engine;
// no binary is TRANSCRIPT_ENGINE_UNAVAILABLE; a bad TRANSCRIPT_ENGINE_THREADS sets the status not ok until a header.
// Door scripts run under cloudcli-tsx as child processes, over a copy of the built binary and bash stand-ins in scratch.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const DOOR = path.join(REPO, "server/modules/transcript-engine/index.ts");
const CHILD_MS = 60000;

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

function tsxRunner() {
  for (const dir of String(process.env.PATH ?? "").split(":")) {
    if (dir && fs.existsSync(path.join(dir, "cloudcli-tsx"))) return path.join(dir, "cloudcli-tsx");
  }
  const home = path.join(os.homedir(), ".claude/scripts/cloudcli-tsx");
  return fs.existsSync(home) ? home : null;
}

/** Runs one door script under cloudcli-tsx; its answer is its stdout line that starts DOOR-ANSWER. */
function runScript(tsx, dir, name, lines, args, env = {}) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, lines.join("\n") + "\n");
  const out = spawnSync(tsx, [file, ...args], {
    cwd: dir,
    encoding: "utf8",
    timeout: CHILD_MS,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, TSX_TSCONFIG_PATH: path.join(REPO, "server/tsconfig.json"), ...env },
  });
  const line = split(out.stdout).reverse().find((text) => text.startsWith("DOOR-ANSWER ")) ?? "";
  return {
    status: out.status,
    signal: out.signal,
    answer: parsed(line.slice("DOOR-ANSWER ".length)),
    stderr: split(String(out.stderr ?? "").trim()).slice(-3).join(" | ").slice(0, 400),
  };
}

const codeOf = (failure) => [failure?.code, failure?.errorCode].find((code) => typeof code === "string" && code.startsWith("TRANSCRIPT_ENGINE_")) ?? null;

const RESIDENTS = "const residents = () => { try { return execFileSync('pgrep', ['-a', '-P', String(process.pid)], { encoding: 'utf8' }).split('\\n').filter((line) => / serve$/.test(line)); } catch { return []; } };";
const FAILURE = "const failure = async (promise) => { try { await promise; return null; } catch (error) { return { code: error?.code ?? null, errorCode: error?.errorCode ?? null, message: String(error?.message ?? error) }; } };";

const transcript = () => [1, 2].map((n) => JSON.stringify({ type: "assistant", uuid: "a" + n, message: { id: "msg_" + n, role: "assistant", content: [], usage: { input_tokens: n } } })).join("\n") + "\n";

const header = (protocol, verbs) => JSON.stringify({ engine: "transcript-engine", protocol, verb: "serve", version: "0.0.0-standin", verbs });

function standIn(dir, name, lines) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, ["#!/bin/bash", ...lines].join("\n") + "\n", { mode: 0o755 });
  return file;
}

const REAL_SCRIPT = [
  "import fs from 'node:fs';",
  "import { execFileSync } from 'node:child_process';",
  "const [door, file] = process.argv.slice(2);",
  "const copy = process.env.TRANSCRIPT_ENGINE_BIN;",
  "const engine = await import(door);",
  RESIDENTS,
  "const pidOf = (line) => Number(String(line ?? '').split(' ')[0]);",
  "const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };",
  "const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));",
  "const gone = async (pid) => { if (!Number.isInteger(pid) || pid <= 1) return false; for (let i = 0; i < 150 && alive(pid); i += 1) await pause(20); return !alive(pid); };",
  "const out = { steps: [] };",
  "const first = JSON.stringify(await engine.readClaudeUsageRows(file));",
  "const step = async (label) => { const rows = await engine.readClaudeUsageRows(file); const lines = residents(); out.steps.push({ label, same: JSON.stringify(rows) === first, residents: lines, status: engine.transcriptEngineStatus() }); return pidOf(lines[0]); };",
  "out.a = await step('first');",
  "fs.utimesSync(copy, new Date(), new Date(Date.now() + 3600 * 1000));",
  "out.b = await step('rebuilt');",
  "out.retiredA = await gone(out.a);",
  "process.env.TRANSCRIPT_ENGINE_THREADS = '2';",
  "out.c = await step('threads');",
  "out.retiredB = await gone(out.b);",
  "if (Number.isInteger(out.c) && out.c > 1 && residents().some((line) => pidOf(line) === out.c)) { process.kill(out.c, 'SIGKILL'); out.killed = await gone(out.c); }",
  "await pause(200);",
  "out.statusAfterKill = engine.transcriptEngineStatus();",
  "out.d = await step('after kill');",
  "process.stdout.write('DOOR-ANSWER ' + JSON.stringify(out) + '\\n');",
];

const STANDIN_SCRIPT = [
  "const [door, file, exitsOnServe, protocolTwo, usageOnly, none, real] = process.argv.slice(2);",
  "const engine = await import(door);",
  FAILURE,
  "const out = {};",
  "out.doubleLoss = await failure(engine.readClaudeUsageRows(file));",
  "process.env.TRANSCRIPT_ENGINE_BIN = exitsOnServe;",
  "out.exitsOnServe = await failure(engine.readClaudeUsageRows(file));",
  "process.env.TRANSCRIPT_ENGINE_BIN = protocolTwo;",
  "out.protocolTwo = await failure(engine.readClaudeUsageRows(file));",
  "process.env.TRANSCRIPT_ENGINE_BIN = usageOnly;",
  "out.usageOnly = await failure(engine.readTitleRows([file]));",
  "process.env.TRANSCRIPT_ENGINE_BIN = none;",
  "out.none = await failure(engine.readClaudeUsageRows(file));",
  "process.env.TRANSCRIPT_ENGINE_BIN = real;",
  "process.env.TRANSCRIPT_ENGINE_THREADS = '0';",
  "out.badThreads = await failure(engine.readClaudeUsageRows(file));",
  "out.badThreadsStatus = engine.transcriptEngineStatus();",
  "delete process.env.TRANSCRIPT_ENGINE_THREADS;",
  "try { out.recovered = (await engine.readClaudeUsageRows(file)).length; } catch (error) { out.recovered = String(error?.message ?? error); }",
  "out.recoveredStatus = engine.transcriptEngineStatus();",
  "process.stdout.write('DOOR-ANSWER ' + JSON.stringify(out) + '\\n');",
];

runCase(async (t) => {
  const tsx = tsxRunner();
  if (!tsx) return broken("cloudcli-tsx is neither on PATH nor at ~/.claude/scripts/cloudcli-tsx");
  if (!fs.existsSync(ENGINE)) return broken("there is no engine at " + ENGINE + ": npm run build:engine builds it");
  const dir = await scratchDir(t, "door-relaunch");
  const file = path.join(dir, "t1.jsonl");
  fs.writeFileSync(file, transcript());
  const wrong = [];

  fs.mkdirSync(path.join(dir, "bin"));
  const copy = path.join(dir, "bin", "transcript-engine");
  fs.copyFileSync(ENGINE, copy);
  fs.chmodSync(copy, 0o755);
  const real = runScript(tsx, dir, "real.ts", REAL_SCRIPT, [DOOR, file], { TRANSCRIPT_ENGINE_BIN: copy, TRANSCRIPT_ENGINE_THREADS: "" });
  const r = real.answer;
  if (real.signal || real.status !== 0 || !r) {
    wrong.push("the key-change script " + (real.signal ? "was still running after " + CHILD_MS + " ms" : "exited " + real.status + " with no answer") + ": " + real.stderr);
  } else {
    const pids = [r.a, r.b, r.c, r.d];
    for (const s of r.steps) {
      if (!s.same || s.residents.length !== 1) wrong.push("the " + s.label + " call was answered " + (s.same ? "" : "differently ") + "with residents " + JSON.stringify(s.residents));
    }
    if (!pids.every((pid) => Number.isInteger(pid) && pid > 1) || new Set(pids).size !== 4) {
      wrong.push("the residents across first, rebuilt, threads and after-kill were " + JSON.stringify(pids) + ", not four different ones");
    }
    if (r.retiredA !== true) wrong.push("the resident before the rebuild (" + r.a + ") did not exit once the next call found the key changed");
    if (r.retiredB !== true) wrong.push("the resident before TRANSCRIPT_ENGINE_THREADS=2 (" + r.b + ") did not exit");
    if (!String(r.steps[2]?.residents?.[0] ?? "").includes("--threads 2")) wrong.push("the THREADS=2 resident runs " + JSON.stringify(r.steps[2]?.residents?.[0]) + ", not --threads 2");
    if (String(r.steps[1]?.residents?.[0] ?? "").includes("--threads")) wrong.push("the rebuilt resident runs " + JSON.stringify(r.steps[1]?.residents?.[0]) + " with no THREADS set");
    if (r.killed !== true) wrong.push("the resident " + r.c + " was not SIGKILLed and gone");
    if (r.statusAfterKill?.ok !== false) wrong.push("after its resident was killed the status is " + JSON.stringify(r.statusAfterKill) + ", not not ok");
    if (r.steps[3]?.status?.ok !== true) wrong.push("after the next call's resident answered the status is " + JSON.stringify(r.steps[3]?.status) + ", not ok");
  }

  const log = path.join(dir, "standin.log");
  const dying = standIn(dir, "dying", ["echo launch >> \"$STANDIN_LOG\"", "echo '" + header(1, ["usage", "titles"]) + "'",
    "IFS= read -r line || exit 0", "echo request >> \"$STANDIN_LOG\"", "echo 'stand-in lost its request' >&2", "exit 1"]);
  const exitsOnServe = standIn(dir, "exits-on-serve", ["echo 'error: unknown verb \"serve\"' >&2", "exit 2"]);
  const protocolTwo = standIn(dir, "protocol-two", ["echo '" + header(2, ["usage", "titles"]) + "'",
    "IFS= read -r line || exit 0", "echo 'the protocol-2 stand-in was sent a request' >&2", "exit 1"]);
  const usageOnly = standIn(dir, "usage-only", ["echo '" + header(1, ["usage"]) + "'",
    "IFS= read -r line || exit 0", "echo 'the usage-only stand-in was sent a request' >&2", "exit 1"]);
  const none = path.join(dir, "bin", "no-such-engine");
  const stand = runScript(tsx, dir, "standins.ts", STANDIN_SCRIPT, [DOOR, file, exitsOnServe, protocolTwo, usageOnly, none, ENGINE],
    { TRANSCRIPT_ENGINE_BIN: dying, STANDIN_LOG: log, TRANSCRIPT_ENGINE_THREADS: "" });
  const s = stand.answer;
  if (stand.signal || stand.status !== 0 || !s) {
    wrong.push("the stand-in script " + (stand.signal ? "was still running after " + CHILD_MS + " ms" : "exited " + stand.status + " with no answer") + ": " + stand.stderr);
  } else {
    const sends = fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("\n").filter((line) => line === "request").length : 0;
    if (codeOf(s.doubleLoss) !== "TRANSCRIPT_ENGINE_FAILED" || !String(s.doubleLoss?.message).includes("stand-in lost its request")) {
      wrong.push("a request lost twice was " + JSON.stringify(s.doubleLoss).slice(0, 200) + ", not TRANSCRIPT_ENGINE_FAILED with the stand-in's stderr line");
    }
    if (sends !== 2) wrong.push("the lost request was sent " + sends + " times, not twice");
    for (const [label, failure] of [["a binary that exits on serve", s.exitsOnServe], ["a protocol-2 header", s.protocolTwo], ["a header whose verbs lack titles", s.usageOnly]]) {
      if (codeOf(failure) !== "TRANSCRIPT_ENGINE_STALE" || !String(failure?.message).includes("npm run build:engine")) {
        wrong.push(label + " gave " + JSON.stringify(failure).slice(0, 200) + ", not TRANSCRIPT_ENGINE_STALE naming npm run build:engine");
      }
    }
    if (codeOf(s.none) !== "TRANSCRIPT_ENGINE_UNAVAILABLE") wrong.push("no binary gave " + JSON.stringify(s.none).slice(0, 200) + ", not TRANSCRIPT_ENGINE_UNAVAILABLE");
    if (!codeOf(s.badThreads) || s.badThreadsStatus?.ok !== false) {
      wrong.push("TRANSCRIPT_ENGINE_THREADS=0 gave " + JSON.stringify(s.badThreads).slice(0, 160) + " with the status " + JSON.stringify(s.badThreadsStatus) + ", not a refusal and not ok");
    }
    if (!(typeof s.recovered === "number" && s.recovered > 0) || s.recoveredStatus?.ok !== true) {
      wrong.push("with THREADS unset again the call gave " + JSON.stringify(s.recovered) + " and the status " + JSON.stringify(s.recoveredStatus) + ", not rows and ok");
    }
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("a rebuilt binary, THREADS=2 and a SIGKILL each brought one new resident (" + [r.a, r.b, r.c, r.d].join(" → ") + ") with the old one gone and the kill read not ok until the next answer; " +
    "a twice-lost request is FAILED after two sends; exit-on-serve, protocol 2 and a missing verb are STALE; no binary is UNAVAILABLE; THREADS=0 reads not ok until a header");
});
