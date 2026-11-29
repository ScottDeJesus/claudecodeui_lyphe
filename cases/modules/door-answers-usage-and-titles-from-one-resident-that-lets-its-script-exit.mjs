// protects: server/modules/transcript-engine/engine-resident.ts, server/modules/transcript-engine/index.ts, server/modules/transcript-engine/engine-status.ts, server/modules/transcript-engine/engine-process.ts
// writes: none
//
// The door's resident (rust-transcript-readers-rest, seam 2). A script that imports the door has readClaudeUsageRows and
// readTitleRows answered by ONE transcript-engine serve child, with exactly the records the one-shot verbs write (a
// 300 KB line of multi-byte text included, so lines cross pipe reads); a refused request is TRANSCRIPT_ENGINE_FAILED
// with the status still ok at the crate's version; and the script exits on its own, its resident gone with it.
// The script runs under cloudcli-tsx as a child process over a transcript the case writes; the binary is the built one.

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

/** A one-shot run: its exit, its header and its records. */
function oneShot(args, input) {
  const out = spawnSync(ENGINE, args, { input, encoding: "utf8", timeout: 60000 });
  const lines = split(out.stdout);
  return { error: out.error, status: out.status, stderr: out.stderr, header: parsed(lines[0]), records: lines.slice(1).map(parsed) };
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

const usage = (n) => ({ input_tokens: n, cache_read_input_tokens: 100 * n, output_tokens: n + 7 });

function transcript() {
  const wide = "ü✨標".repeat(40000);
  return [
    { type: "user", sessionId: "s1", uuid: "u1", message: { role: "user", content: "hello" } },
    { type: "custom-title", customTitle: "標題 ✨ é", sessionId: "s1" },
    { type: "assistant", isSidechain: false, uuid: "a1", message: { id: "msg_1", role: "assistant", content: [{ type: "text", text: wide }], usage: usage(1) } },
    { type: "ai-title", aiTitle: "An engine title", sessionId: "s1" },
    { type: "assistant", isSidechain: true, uuid: "a2", message: { id: "msg_2", role: "assistant", content: [], usage: usage(2) } },
    { type: "assistant", uuid: "a3", message: { id: "msg_3", role: "assistant", content: [{ type: "text", text: "end" }], usage: usage(3) } },
    { type: "last-prompt", lastPrompt: wide + " end", sessionId: "s1" },
  ].map((row) => JSON.stringify(row)).join("\n") + "\n";
}

const SCRIPT = [
  "import { execFileSync } from 'node:child_process';",
  "const [door, file, missing] = process.argv.slice(2);",
  "const engine = await import(door);",
  RESIDENTS,
  FAILURE,
  "const out = {};",
  "out.usage = await engine.readClaudeUsageRows(file);",
  "out.titles = await engine.readTitleRows([file, missing]);",
  "out.usageAgain = await engine.readClaudeUsageRows(file);",
  "out.residents = residents();",
  "out.refusal = await failure(engine.readClaudeUsageRows(missing));",
  "out.status = engine.transcriptEngineStatus();",
  "out.residentsAfter = residents();",
  "process.stdout.write('DOOR-ANSWER ' + JSON.stringify(out) + '\\n');",
];

runCase(async (t) => {
  const tsx = tsxRunner();
  if (!tsx) return broken("cloudcli-tsx is neither on PATH nor at ~/.claude/scripts/cloudcli-tsx");
  const version = crateVersion();
  const dir = await scratchDir(t, "door-resident");
  const file = path.join(dir, "t1.jsonl");
  const missing = path.join(dir, "no-such.jsonl");
  fs.writeFileSync(file, transcript());
  const usageOneShot = oneShot(["usage", file]);
  if (usageOneShot.error || usageOneShot.status !== 0) {
    return broken("one-shot usage of the built engine " + ENGINE + " did not run: " + (usageOneShot.error?.message ?? lastLine(usageOneShot.stderr)));
  }
  const titlesOneShot = oneShot(["titles"], JSON.stringify({ files: [file, missing] }));
  const run = runScript(tsx, dir, "door.ts", SCRIPT, [DOOR, file, missing], { TRANSCRIPT_ENGINE_THREADS: "" });
  if (run.signal || run.status !== 0 || !run.answer) {
    return broken("the door script " + (run.signal ? "was still running after " + CHILD_MS + " ms (" + run.signal + "): something kept it alive" : "exited " + run.status + " with no answer") + ": " + run.stderr);
  }
  const answer = run.answer;
  const wrong = [];
  if (canonical(answer.usage) !== canonical(usageOneShot.records)) wrong.push("readClaudeUsageRows gave " + canonical(answer.usage).slice(0, 160) + ", not the one-shot's " + usageOneShot.records.length + " records");
  if (canonical(answer.usageAgain) !== canonical(usageOneShot.records)) wrong.push("a second readClaudeUsageRows gave " + canonical(answer.usageAgain).slice(0, 160));
  const wantTitles = [{ rows: titlesOneShot.records[0]?.rows }, { error: titlesOneShot.records[1]?.error }];
  if (canonical(answer.titles) !== canonical(wantTitles)) wrong.push("readTitleRows gave " + canonical(answer.titles).slice(0, 200) + ", not the one-shot's rows and error");
  if (!Array.isArray(answer.residents) || answer.residents.length !== 1) {
    wrong.push("the door's calls left " + JSON.stringify(answer.residents) + " as its transcript-engine serve children, not one");
  }
  if (canonical(answer.residentsAfter) !== canonical(answer.residents)) wrong.push("after a refusal the residents are " + JSON.stringify(answer.residentsAfter) + ", not the same one");
  if (codeOf(answer.refusal) !== "TRANSCRIPT_ENGINE_FAILED") wrong.push("usage of a missing file was " + JSON.stringify(answer.refusal).slice(0, 200) + ", not TRANSCRIPT_ENGINE_FAILED");
  if (answer.status?.ok !== true || answer.status?.version !== version) wrong.push("after the refusal the status is " + JSON.stringify(answer.status) + ", not ok at " + version);
  const pid = Number(String(answer.residents?.[0] ?? "").split(" ")[0]);
  if (Number.isInteger(pid) && pid > 1) {
    let alive = true;
    for (let i = 0; i < 100 && alive; i += 1) {
      try { process.kill(pid, 0); await new Promise((resolve) => setTimeout(resolve, 50)); } catch { alive = false; }
    }
    if (alive) wrong.push("the resident " + pid + " still ran 5 s after its script exited");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("one resident (" + answer.residents[0] + ") answered two usage reads (" + usageOneShot.records.length + " records) and titles as the one-shot verbs do; " +
    "a missing file is TRANSCRIPT_ENGINE_FAILED with the status ok at " + version + "; the script exited on its own and its resident with it");
});
