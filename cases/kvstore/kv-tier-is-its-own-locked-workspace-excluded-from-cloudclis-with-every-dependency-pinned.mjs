// kv-tier is a Cargo workspace of its own (ssd-context-store, phase 1: the store). rust/Cargo.toml's [workspace] excludes
// "kv-tier", so CloudCLI's workspace and scripts/build-engine.mjs never build it; rust/kv-tier/Cargo.toml carries its own
// [workspace], [package] name kv_tier, [lib] crate-type staticlib and rlib, and every [dependencies] entry pinned with "="
// at the version its own git-tracked Cargo.lock holds; cargo metadata --locked --offline resolves it with no lock update,
// and CloudCLI's workspace lists no kv_tier. Nothing is built and nothing is written.
//
// protects: rust/Cargo.toml, rust/kv-tier/Cargo.toml, rust/kv-tier/Cargo.lock, rust/rust-toolchain.toml
// writes: none

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CRATE = path.join(REPO, "rust", "kv-tier");
const RUN_MS = 90000;

const lastLine = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).pop() || "(nothing on stderr)";

function findCargo() {
  const home = path.join(process.env.HOME || os.homedir(), ".cargo", "bin", "cargo");
  const onPath = (process.env.PATH || "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, "cargo"));
  return [home, ...onPath].find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } }) || null;
}

/** The lines of each [section] of a TOML file, by section name. */
function sections(text) {
  const out = new Map();
  let name = "";
  out.set(name, []);
  for (const line of text.split("\n")) {
    const head = /^\s*\[([^\[\]]+)\]\s*(#.*)?$/.exec(line);
    if (head) { name = head[1].trim(); if (!out.has(name)) out.set(name, []); continue; }
    out.get(name).push(line);
  }
  return out;
}

function locked(lock) {
  const found = new Map();
  for (const block of lock.split("[[package]]").slice(1)) {
    const name = /^name = "([^"]+)"/m.exec(block);
    const version = /^version = "([^"]+)"/m.exec(block);
    if (name && version) found.set(name[1], [...(found.get(name[1]) || []), version[1]]);
  }
  return found;
}

runCase(async () => {
  const wrong = [];
  const readRepo = (relative) => {
    try { return fs.readFileSync(path.join(REPO, relative), "utf8"); }
    catch (error) { wrong.push(relative + " cannot be read (" + (error.code || error.message) + ")"); return null; }
  };
  const root = readRepo("rust/Cargo.toml");
  const manifest = readRepo("rust/kv-tier/Cargo.toml");
  const lock = readRepo("rust/kv-tier/Cargo.lock");
  if (root !== null) {
    const ws = (sections(root).get("workspace") || []).join("\n");
    const exclude = /^\s*exclude\s*=\s*\[([\s\S]*?)\]/m.exec(ws);
    if (!exclude || !/"kv-tier"/.test(exclude[1])) wrong.push("rust/Cargo.toml's [workspace] does not exclude \"kv-tier\"");
  }
  let pinned = [];
  if (manifest !== null) {
    const s = sections(manifest);
    if (!s.has("workspace")) wrong.push("rust/kv-tier/Cargo.toml has no [workspace] table of its own");
    const pkg = (s.get("package") || []).join("\n");
    if (!/^\s*name\s*=\s*"kv_tier"/m.test(pkg)) wrong.push("[package] name is not \"kv_tier\"");
    const lib = (s.get("lib") || []).join("\n");
    const types = /crate-type\s*=\s*\[([^\]]*)\]/.exec(lib);
    if (!types || !/"staticlib"/.test(types[1]) || !/"rlib"/.test(types[1])) wrong.push("[lib] crate-type is not staticlib and rlib (" + (types ? types[1].trim() : "none") + ")");
    for (const line of s.get("dependencies") || []) {
      const dep = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(line);
      if (!dep) continue;
      const version = /^"([^"]*)"/.exec(dep[2].trim()) || /version\s*=\s*"([^"]*)"/.exec(dep[2]);
      pinned.push({ name: dep[1], want: version ? version[1] : "(no version)" });
    }
    if (pinned.length === 0) wrong.push("rust/kv-tier/Cargo.toml names no dependency");
  }
  if (lock !== null) {
    const versions = locked(lock);
    for (const { name, want } of pinned) {
      if (!want.startsWith("=")) { wrong.push(name + " is required as " + JSON.stringify(want) + ", not pinned with ="); continue; }
      const have = versions.get(name) || [];
      if (!have.includes(want.slice(1))) wrong.push(name + " is pinned " + want + " but the lock holds " + (have.join(", ") || "none"));
    }
    const ignored = spawnSync("git", ["-C", REPO, "check-ignore", "-q", "rust/kv-tier/Cargo.lock"]).status;
    if (ignored === 0) wrong.push("rust/kv-tier/Cargo.lock is ignored by git");
  }
  const cargo = findCargo();
  if (!cargo) wrong.push("no cargo in ~/.cargo/bin or on PATH");
  else if (manifest !== null) {
    const meta = spawnSync(cargo, ["metadata", "--locked", "--offline", "--format-version", "1", "--manifest-path", path.join(CRATE, "Cargo.toml")],
      { cwd: CRATE, encoding: "utf8", timeout: RUN_MS, maxBuffer: 64 * 1024 * 1024 });
    if (meta.status !== 0) wrong.push("cargo metadata --locked --offline over rust/kv-tier exited " + meta.status + ": " + lastLine(meta.stderr || meta.error?.message));
    else {
      const m = JSON.parse(meta.stdout);
      const members = m.packages.filter((p) => m.workspace_members.includes(p.id)).map((p) => p.name);
      if (members.join(",") !== "kv_tier") wrong.push("kv-tier's workspace members are " + JSON.stringify(members) + ", not [\"kv_tier\"]");
      if (path.resolve(m.workspace_root) !== CRATE) wrong.push("kv-tier's workspace root is " + m.workspace_root);
    }
    const outer = spawnSync(cargo, ["metadata", "--no-deps", "--offline", "--format-version", "1", "--manifest-path", path.join(REPO, "rust", "Cargo.toml")],
      { cwd: path.join(REPO, "rust"), encoding: "utf8", timeout: RUN_MS, maxBuffer: 64 * 1024 * 1024 });
    if (outer.status !== 0) wrong.push("cargo metadata over rust/Cargo.toml exited " + outer.status + ": " + lastLine(outer.stderr || outer.error?.message));
    else if (JSON.parse(outer.stdout).packages.some((p) => p.name === "kv_tier")) wrong.push("CloudCLI's workspace lists kv_tier");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("CloudCLI's workspace excludes kv-tier; kv-tier is its own workspace of kv_tier (staticlib, rlib) with " + pinned.length +
    " = pins held by its tracked lock (" + pinned.map((p) => p.name + p.want).join(", ") + ") and resolves --locked --offline");
});
