// protects: rust/transcript-engine/src/serve.rs, rust/transcript-engine/src/main.rs, rust/transcript-engine/Cargo.toml, server/modules/transcript-engine/engine-resident.ts, server/modules/transcript-engine/engine-status.ts, server/modules/transcript-engine/index.ts
// writes: none
//
// The joined engine runs once (rust-transcript-readers-rest, phase 5): the built binary's serve header lists exactly usage, titles,
// rows, subagents and tail at the crate's version and serve exits 0 when its stdin closes; the dev server on :3011 reports
// transcriptEngine ok at that same version on /health; and exactly one transcript-engine serve process runs under the process
// listening on :3011 (another server's resident, the prod one, is not counted).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BIN = path.join(REPO, "rust/target/release/transcript-engine");
const PORT = 3011;
const VERBS = ["rows", "subagents", "tail", "titles", "usage"];

function crateVersion() {
  const toml = fs.readFileSync(path.join(REPO, "rust/transcript-engine/Cargo.toml"), "utf8");
  const match = /^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m.exec(toml);
  return match ? match[1] : null;
}

function listenerPid() {
  const out = spawnSync("ss", ["-ltnpH", "sport = :" + PORT], { encoding: "utf8" });
  const match = /pid=(\d+)/.exec(String(out.stdout || ""));
  return match ? Number(match[1]) : null;
}

function processTable() {
  const table = new Map();
  for (const name of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const stat = fs.readFileSync("/proc/" + name + "/stat", "utf8");
      const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
      const argv = fs.readFileSync("/proc/" + name + "/cmdline", "utf8").split("\0").filter(Boolean);
      table.set(Number(name), { ppid, argv });
    } catch {
      // the process ended while the table was read
    }
  }
  return table;
}

function descendsFrom(table, pid, root) {
  let at = pid;
  for (let hops = 0; hops < 64 && at > 1; hops += 1) {
    if (at === root) return true;
    at = table.get(at)?.ppid ?? 0;
  }
  return false;
}

runCase(async () => {
  if (!fs.existsSync(BIN)) return cannotRun(BIN + " is not built (npm run build:engine)");
  const version = crateVersion();
  if (!version) return cannotRun("rust/transcript-engine/Cargo.toml names no package version");
  const wrong = [];

  const serve = spawnSync(BIN, ["serve"], { input: "", encoding: "utf8", timeout: 20000 });
  let header = null;
  try {
    header = JSON.parse(String(serve.stdout || "").split("\n")[0]);
  } catch {
    // judged below
  }
  if (!header || header.verb !== "serve") wrong.push("serve wrote no serve header: " + String(serve.stdout || serve.stderr || "").slice(0, 160));
  else {
    const verbs = [...(header.verbs || [])].sort();
    if (verbs.join(",") !== VERBS.join(",")) wrong.push("serve's header lists " + JSON.stringify(header.verbs) + ", not exactly " + VERBS.join(", "));
    if (header.version !== version) wrong.push("serve's header says version " + header.version + ", Cargo.toml " + version);
  }
  if (serve.status !== 0) wrong.push("serve exited " + serve.status + " when its stdin closed");

  let health = null;
  try {
    const res = await fetch("http://127.0.0.1:" + PORT + "/health", { signal: AbortSignal.timeout(10000) });
    health = await res.json();
  } catch (error) {
    return cannotRun("the dev server on :" + PORT + " did not answer /health: " + error.message);
  }
  const engine = health && health.transcriptEngine;
  if (!engine || engine.ok !== true || engine.version !== version) wrong.push("/health says transcriptEngine " + String(JSON.stringify(engine)).slice(0, 200) + ", not ok at " + version);

  const root = listenerPid();
  if (!root) return cannotRun("no process this user can see listens on :" + PORT);
  const table = processTable();
  const residents = [...table]
    .filter(([pid, p]) => p.argv.some((arg) => path.basename(arg) === "transcript-engine") && p.argv.includes("serve") && descendsFrom(table, pid, root))
    .map(([pid]) => pid);
  if (residents.length !== 1) wrong.push(residents.length + " transcript-engine serve processes run under :" + PORT + "'s listener (pid " + root + ")" + (residents.length ? ": " + residents.join(", ") : ""));

  if (wrong.length) return broken(wrong.join(" | "));
  return held("serve lists " + VERBS.join(", ") + " at " + version + "; /health says ok at " + version + "; one resident (pid " + residents[0] + ") under :" + PORT + "'s listener (pid " + root + ")");
});
