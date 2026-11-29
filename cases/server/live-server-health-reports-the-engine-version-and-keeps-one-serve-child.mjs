// protects: server/modules/transcript-engine/engine-resident.ts, server/modules/transcript-engine/engine-status.ts, server/modules/transcript-engine/index.ts, rust/transcript-engine/Cargo.toml
// writes: none
//
// The live server keeps the door's resident (rust-transcript-readers-rest, seam 2): GET /health on :3011 reads
// transcriptEngine ok with the version rust/transcript-engine/Cargo.toml names (the serve header's), and the process
// listening on :3011 has exactly one transcript-engine serve child. Read only: one GET, ss and pgrep.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const URL = "http://127.0.0.1:3011/health";

function split(text) {
  const lines = String(text ?? "").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function crateVersion() {
  const toml = fs.readFileSync(path.join(REPO, "rust/transcript-engine/Cargo.toml"), "utf8");
  return /^version\s*=\s*"([^"]+)"/m.exec(toml)?.[1] ?? null;
}

runCase(async () => {
  const version = crateVersion();
  let body;
  try {
    const response = await fetch(URL, { signal: AbortSignal.timeout(10000) });
    body = await response.json();
  } catch (error) {
    return broken("GET " + URL + " gave no JSON: " + (error?.message ?? error));
  }
  const engine = body?.transcriptEngine;
  const wrong = [];
  if (!engine || engine.ok !== true || engine.version !== version) {
    wrong.push("/health's transcriptEngine is " + JSON.stringify(engine ?? null).slice(0, 240) + ", not ok at version " + version);
  }
  const ss = spawnSync("ss", ["-ltnpH", "sport = :3011"], { encoding: "utf8" });
  const listeners = [...new Set([...String(ss.stdout).matchAll(/pid=(\d+)/g)].map((match) => Number(match[1])))];
  if (!listeners.length) return broken("ss names no process listening on :3011: " + String(ss.stdout || ss.stderr).trim().slice(0, 200));
  const residents = listeners.flatMap((pid) => split(spawnSync("pgrep", ["-a", "-P", String(pid)], { encoding: "utf8" }).stdout)
    .filter((line) => line.includes("transcript-engine") && / serve$/.test(line)));
  if (residents.length !== 1) wrong.push("the :3011 server (" + listeners.join(", ") + ") has " + residents.length + " transcript-engine serve children: " + JSON.stringify(residents).slice(0, 240));
  if (wrong.length) return broken(wrong.join("; "));
  return held("/health reads transcriptEngine ok at " + engine.version + "; the :3011 server (" + listeners.join(", ") + ") has one resident: " + residents[0]);
});
