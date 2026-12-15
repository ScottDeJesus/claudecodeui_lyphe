// The store's own unit tests stand (ssd-context-store, phase 1: the store): cargo test --locked in rust/kv-tier exits 0 with
// "test result: ok", and among its passing tests are the four the design asks for — LRU victim rules (a name holding lru or
// victim), the ring wrap (ring or wrap), truncating a partial block (truncat) and the floor refusal (floor). The tests build into
// the crate's own target/; their backing files are their own (a temp folder on /home).
//
// protects: rust/kv-tier/src, rust/kv-tier/Cargo.toml, rust/kv-tier/Cargo.lock
// writes: none

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CRATE = path.join(REPO, "rust", "kv-tier");
const TARGET = path.join(CRATE, "target");
const TEST_MS = 270000;
const TOPICS = [["LRU victims", /lru|victim/i], ["the ring wrap", /ring|wrap/i], ["truncating a partial block", /truncat/i], ["the floor refusal", /floor/i]];

const lastLine = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).pop() || "(nothing printed)";

function findCargo() {
  const home = path.join(process.env.HOME || os.homedir(), ".cargo", "bin", "cargo");
  const onPath = (process.env.PATH || "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, "cargo"));
  return [home, ...onPath].find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } }) || null;
}

runCase(async () => {
  const cargo = findCargo();
  if (!cargo) return broken("no cargo in ~/.cargo/bin or on PATH");
  if (!fs.existsSync(path.join(CRATE, "Cargo.toml"))) return broken("rust/kv-tier/Cargo.toml is not there to test");
  const r = spawnSync(cargo, ["test", "--locked"], { cwd: CRATE, encoding: "utf8", timeout: TEST_MS,
    env: { ...process.env, CARGO_TARGET_DIR: TARGET }, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return broken("cargo test would not finish (" + (r.error.code || r.error.message) + ")");
  const text = (r.stdout || "") + "\n" + (r.stderr || "");
  const passed = [...text.matchAll(/^test (\S+) \.\.\. ok$/gm)].map((m) => m[1]);
  const wrong = [];
  if (r.status !== 0) wrong.push("cargo test --locked exited " + r.status + ": " + lastLine(r.stderr));
  if (!/test result: ok/.test(text)) wrong.push("no \"test result: ok\" line");
  for (const [topic, pattern] of TOPICS) if (!passed.some((n) => pattern.test(n))) wrong.push("no passing test named for " + topic);
  if (wrong.length) return broken(wrong.join("; ") + " (" + passed.length + " passed)");
  return held(passed.length + " tests passed, covering " + TOPICS.map((t) => t[0] + " (" + passed.find((n) => t[1].test(n)) + ")").join(", "));
});
