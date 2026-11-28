// protects: rust/transcript-engine/src/lines.rs, rust/transcript-engine/src/serve.rs
// writes: none
//
// A resident engine must not keep each thread's largest file (rust-transcript-readers-rest, seam 1): lines.rs puts a
// file buffer back in its thread's slot only while its capacity is 4 MiB or less; a larger one is freed. One serve
// process on one thread answers titles and then usage of a ~96 MiB scratch transcript; its peak memory shows the file
// was held whole, and after each answer its resident memory is back within 32 MiB of where it started.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const WAIT_MS = 60000;
const FILE_MIB = 96;
const KEPT_LIMIT_KB = 32 * 1024;

const parsed = (line) => { try { return JSON.parse(line); } catch { return undefined; } };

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

/** The process's resident and peak memory in kB, from /proc. */
function memory(pid) {
  const status = fs.readFileSync("/proc/" + pid + "/status", "utf8");
  const kb = (key) => Number(new RegExp("^" + key + ":\\s+(\\d+) kB", "m").exec(status)?.[1] ?? NaN);
  return { rss: kb("VmRSS"), hwm: kb("VmHWM") };
}

runCase(async (t) => {
  const dir = await scratchDir(t, "engine-serve-buffer");
  const big = path.join(dir, "big.jsonl");
  const fd = fs.openSync(big, "w");
  fs.writeSync(fd, JSON.stringify({ type: "custom-title", customTitle: "a big transcript", sessionId: "s1" }) + "\n");
  const filler = JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "x".repeat(1 << 20) }] } }) + "\n";
  for (let i = 0; i < FILE_MIB; i += 1) fs.writeSync(fd, filler);
  fs.closeSync(fd);
  const fileKb = Math.round(fs.statSync(big).size / 1024);

  const child = spawn(ENGINE, ["--threads", "1", "serve"], { stdio: ["pipe", "pipe", "pipe"] });
  const spawned = await new Promise((resolve) => { child.once("spawn", () => resolve(null)); child.once("error", resolve); });
  if (spawned) return broken("the engine " + ENGINE + " would not run (" + (spawned.code || spawned.message) + "): npm run build:engine builds it");
  child.stdin.on("error", () => undefined);
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  const exited = new Promise((resolve) => child.on("close", (code, signal) => resolve({ code, signal })));
  const reader = lineReader(child.stdout);
  const header = parsed(await reader.next(WAIT_MS));
  if (header?.verb !== "serve") {
    child.kill("SIGKILL");
    return broken("serve wrote no header: " + JSON.stringify(header) + " " + stderr.trim().split("\n").pop());
  }
  const before = memory(child.pid);
  const ask = async (request) => {
    child.stdin.write(JSON.stringify(request) + "\n");
    for (;;) {
      const line = await reader.next(WAIT_MS);
      if (typeof line !== "string") return null;
      const value = parsed(line);
      if (Array.isArray(value)) return value;
    }
  };
  const titled = await ask({ id: 1, verb: "titles", args: [], job: { files: [big] } });
  const afterTitles = memory(child.pid);
  const used = await ask({ id: 2, verb: "usage", args: [big], job: null });
  const afterUsage = memory(child.pid);
  child.stdin.end();
  const killer = setTimeout(() => child.kill("SIGKILL"), WAIT_MS);
  const end = await exited;
  clearTimeout(killer);

  const wrong = [];
  if (JSON.stringify(titled) !== JSON.stringify(["done", 1])) wrong.push("titles of the big file ended " + JSON.stringify(titled));
  if (JSON.stringify(used) !== JSON.stringify(["done", 2])) wrong.push("usage of the big file ended " + JSON.stringify(used));
  if (!(afterUsage.hwm - before.rss >= fileKb * 0.9)) {
    wrong.push("peak memory rose " + (afterUsage.hwm - before.rss) + " kB over the start, less than the " + fileKb + " kB file: the measure did not see the file held");
  }
  for (const [label, after] of [["titles", afterTitles], ["usage", afterUsage]]) {
    if (!(after.rss - before.rss < KEPT_LIMIT_KB)) {
      wrong.push("after " + label + " of the " + fileKb + " kB file resident memory is " + after.rss + " kB, " + (after.rss - before.rss) + " kB over the start: a buffer past 4 MiB was kept");
    }
  }
  if (end.code !== 0) wrong.push("closing stdin ended serve " + (end.signal || "exit " + end.code));
  if (wrong.length) return broken(wrong.join("; "));
  return held("a " + fileKb + " kB file peaked the resident at " + afterUsage.hwm + " kB from " + before.rss + " kB; after titles it held " +
    afterTitles.rss + " kB and after usage " + afterUsage.rss + " kB, within " + KEPT_LIMIT_KB + " kB of the start; exit 0 at close");
});
