// The lean-context crate and its unit stand (lean-context-mode, phase 1; MAN-10329): rust/Cargo.toml lists lean-context beside
// transcript-engine; every dependency of rust/lean-context/Cargo.toml is pinned with = (serde_json at =1.0.154 with raw_value) and held at that
// version by the committed rust/Cargo.lock, cargo metadata --locked --offline over the workspace exits 0; the crate has no #[test], no tests/ and
// no benches/; the user unit template and deploy/systemd/install-user.sh stand as designed and the system installer still uses sudo. Nothing is
// built and nothing is written.
//
// protects: rust/Cargo.toml, rust/Cargo.lock, rust/lean-context/Cargo.toml, deploy/systemd/user/cloudcli-lean.service, deploy/systemd/install-user.sh, deploy/systemd/install.sh
// writes: none

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WORKSPACE = path.join(REPO, "rust");
const CRATE = path.join(WORKSPACE, "lean-context");
const NEED = ["axum", "tokio", "reqwest", "rusqlite", "blake3", "serde", "serde_json"];
const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return null; } };

function findCargo() {
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, "cargo"));
  const home = path.join(process.env.HOME || os.homedir(), ".cargo", "bin", "cargo");
  return [...dirs, home].find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } }) || null;
}

function deps(manifest) {
  const out = new Map();
  let inDeps = false;
  for (const line of manifest.split("\n")) {
    const section = /^\s*\[([^\]]+)\]/.exec(line);
    if (section) { inDeps = section[1].trim() === "dependencies"; continue; }
    if (!inDeps) continue;
    const m = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(line);
    if (m) out.set(m[1], { spec: m[2], want: /version\s*=\s*"([^"]*)"/.exec(m[2])?.[1] ?? /^"([^"]*)"/.exec(m[2])?.[1] ?? "" });
  }
  return out;
}

function walk(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])) : [];
}

runCase(async () => {
  const wrong = [];
  const ws = read(path.join(WORKSPACE, "Cargo.toml")) ?? "";
  if (!/members\s*=\s*\[[^\]]*"transcript-engine"[^\]]*"lean-context"|members\s*=\s*\[[^\]]*"lean-context"[^\]]*"transcript-engine"/.test(ws)) wrong.push("rust/Cargo.toml members lack lean-context beside transcript-engine");
  const manifest = read(path.join(CRATE, "Cargo.toml"));
  if (manifest === null) return broken([...wrong, "rust/lean-context/Cargo.toml does not exist"].join("; "));
  if (!/^name\s*=\s*"lean-context"/m.test(manifest)) wrong.push("the package is not named lean-context");
  const pinned = deps(manifest);
  const lock = read(path.join(WORKSPACE, "Cargo.lock")) ?? "";
  const versions = new Map();
  for (const block of lock.split("[[package]]").slice(1)) {
    const n = /^name = "([^"]+)"/m.exec(block);
    const v = /^version = "([^"]+)"/m.exec(block);
    if (n && v) versions.set(n[1], [...(versions.get(n[1]) ?? []), v[1]]);
  }
  for (const name of NEED) if (!pinned.has(name)) wrong.push(`${name} is not a dependency`);
  for (const [name, { spec, want }] of pinned) {
    if (!want.startsWith("=")) wrong.push(`${name} is ${JSON.stringify(want)}, not pinned with =`);
    else if (!(versions.get(name) ?? []).includes(want.slice(1))) wrong.push(`${name} ${want} is not in Cargo.lock`);
    if (name === "serde_json" && (want !== "=1.0.154" || !spec.includes("raw_value"))) wrong.push("serde_json is not =1.0.154 with raw_value");
    if (name === "reqwest" && !(/rustls/.test(spec) && /stream/.test(spec))) wrong.push("reqwest lacks rustls or stream");
    if (name === "rusqlite" && !/bundled/.test(spec)) wrong.push("rusqlite is not bundled");
  }
  if (/^\s*\[\[(test|bench)\]\]/m.test(manifest) || /^\s*\[(dev-dependencies)\]/m.test(manifest)) wrong.push("the manifest declares a test, a bench or dev-dependencies");
  for (const d of ["tests", "benches"]) if (fs.existsSync(path.join(CRATE, d))) wrong.push(`rust/lean-context/${d}/ exists`);
  for (const f of walk(path.join(CRATE, "src")).filter((p) => p.endsWith(".rs"))) if (/#\[(cfg\(test\)|test|bench)\]/.test(read(f))) wrong.push(`${path.relative(REPO, f)} holds a test attribute`);
  const cargo = findCargo();
  if (!cargo) wrong.push("no cargo found");
  else {
    const meta = spawnSync(cargo, ["metadata", "--locked", "--offline", "--filter-platform", "x86_64-unknown-linux-gnu", "--format-version", "1", "--manifest-path", path.join(WORKSPACE, "Cargo.toml")], { cwd: WORKSPACE, encoding: "utf8", timeout: 90000, maxBuffer: 128 * 1024 * 1024 });
    if (meta.status !== 0) wrong.push("cargo metadata --locked --offline exited " + meta.status + ": " + String(meta.stderr).trim().split("\n").pop());
  }
  const unit = read(path.join(REPO, "deploy/systemd/user/cloudcli-lean.service"));
  if (unit === null) wrong.push("deploy/systemd/user/cloudcli-lean.service does not exist");
  else {
    if (!/^ExecStart=__REPO__\/rust\/target\/release\/lean-context\s*$/m.test(unit)) wrong.push("unit ExecStart");
    if (!/^Restart=always\s*$/m.test(unit) || !/^RestartSec=1\s*$/m.test(unit)) wrong.push("unit Restart=always / RestartSec=1");
    if (!/^WantedBy=default\.target\s*$/m.test(unit)) wrong.push("unit WantedBy=default.target");
    if (/^User=/m.test(unit)) wrong.push("a user unit names User=");
    if (!unit.includes("__HOME__") && !unit.includes("__REPO__")) wrong.push("unit has no template words");
  }
  const inst = read(path.join(REPO, "deploy/systemd/install-user.sh"));
  if (inst === null) wrong.push("deploy/systemd/install-user.sh does not exist");
  else {
    if (!/systemctl --user daemon-reload/.test(inst) || !/\.config\/systemd\/user/.test(inst)) wrong.push("install-user.sh does not render into ~/.config/systemd/user and daemon-reload");
    if (inst.split("\n").some((l) => !/^\s*#/.test(l) && /\bsudo\b/.test(l))) wrong.push("install-user.sh uses sudo");
    const syn = spawnSync("bash", ["-n", path.join(REPO, "deploy/systemd/install-user.sh")], { encoding: "utf8" });
    if (syn.status !== 0) wrong.push("install-user.sh does not parse: " + String(syn.stderr).trim().split("\n")[0]);
  }
  if (!/\bsudo\b/.test(read(path.join(REPO, "deploy/systemd/install.sh")) ?? "")) wrong.push("deploy/systemd/install.sh no longer uses sudo (it is to stay as it was)");
  if (wrong.length) return broken(wrong.join("; "));
  return held(`lean-context is a workspace member with ${pinned.size} dependencies pinned with = and locked, no test/bench, unit and install-user.sh as designed`);
});