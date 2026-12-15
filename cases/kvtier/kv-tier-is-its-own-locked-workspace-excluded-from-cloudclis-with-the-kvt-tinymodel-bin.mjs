// protects: rust/Cargo.toml, rust/kv-tier/Cargo.toml, rust/kv-tier/Cargo.lock, rust/rust-toolchain.toml, scripts/build-engine.mjs
// writes: none
// kv-tier is a Cargo workspace of its own (ssd-context-store phases 1 and 2): rust/Cargo.toml's [workspace] excludes "kv-tier" and
// cargo metadata --locked --offline over it still resolves with no kv_tier package; rust/kv-tier/Cargo.toml is package kv_tier
// with [lib] crate-type staticlib and rlib, an empty [workspace] and every dependency pinned with =; its Cargo.lock is not ignored
// by git; cargo metadata --locked --offline over it (run from rust/kv-tier, so rustup takes rust/rust-toolchain.toml) resolves
// with a bin target kvt-tinymodel at src/bin/kvt-tinymodel/main.rs; and scripts/build-engine.mjs never names kv-tier.
// Nothing is built and nothing is written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RUN_MS = 90000;
const lastLine = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).pop() || "(nothing on stderr)";

function findCargo() {
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  if (process.env.CARGO_HOME) dirs.push(path.join(process.env.CARGO_HOME, "bin"));
  dirs.push(path.join(process.env.HOME || os.homedir(), ".cargo", "bin"));
  return dirs.map((d) => path.join(d, "cargo")).find((f) => {
    try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; }
  }) || null;
}

// The lines of one [section] of a TOML file, up to the next section header.
function section(text, name) {
  const out = [];
  let inside = false;
  for (const line of text.split("\n")) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header) { inside = header[1].trim() === name; continue; }
    if (inside) out.push(line);
  }
  return text.split("\n").some((l) => l.trim() === "[" + name + "]") ? out.join("\n") : null;
}

runCase(async () => {
  const wrong = [];
  const readRepo = (rel) => { try { return fs.readFileSync(path.join(REPO, rel), "utf8"); } catch (e) { wrong.push(rel + " cannot be read (" + (e.code || e.message) + ")"); return ""; } };
  const top = readRepo("rust/Cargo.toml");
  const own = readRepo("rust/kv-tier/Cargo.toml");
  const ws = section(top, "workspace") || "";
  if (!/exclude\s*=\s*\[[^\]]*"kv-tier"/.test(ws)) wrong.push("rust/Cargo.toml's [workspace] does not exclude \"kv-tier\"");
  if (own) {
    if (!/^\s*name\s*=\s*"kv_tier"/m.test(section(own, "package") || "")) wrong.push("rust/kv-tier/Cargo.toml's [package] is not named kv_tier");
    const lib = section(own, "lib") || "";
    if (!/crate-type\s*=\s*\[[^\]]*"staticlib"/.test(lib) || !/crate-type\s*=\s*\[[^\]]*"rlib"/.test(lib)) wrong.push("[lib] crate-type is not staticlib and rlib");
    if (section(own, "workspace") === null) wrong.push("rust/kv-tier/Cargo.toml has no [workspace]");
    for (const line of (section(own, "dependencies") || "").split("\n")) {
      const pin = /^\s*([A-Za-z0-9_-]+)\s*=\s*(?:\{[^}]*?version\s*=\s*)?"([^"]*)"/.exec(line);
      if (pin && !pin[2].startsWith("=")) wrong.push(pin[1] + " is required as " + JSON.stringify(pin[2]) + ", not pinned with =");
    }
    if (!fs.existsSync(path.join(REPO, "rust/kv-tier/Cargo.lock"))) wrong.push("rust/kv-tier has no Cargo.lock");
    else if (spawnSync("git", ["-C", REPO, "check-ignore", "-q", "rust/kv-tier/Cargo.lock"]).status === 0) wrong.push("rust/kv-tier/Cargo.lock is ignored by git");
  }
  if (/kv-tier|kv_tier/.test(readRepo("scripts/build-engine.mjs"))) wrong.push("scripts/build-engine.mjs names kv-tier");
  const cargo = findCargo();
  let bin = null;
  if (!cargo) wrong.push("no cargo on PATH, in $CARGO_HOME/bin or in $HOME/.cargo/bin");
  else {
    const meta = (dir) => spawnSync(cargo, ["metadata", "--locked", "--offline", "--format-version", "1", "--no-deps", "--manifest-path", path.join(REPO, dir, "Cargo.toml")],
      { cwd: path.join(REPO, dir), encoding: "utf8", timeout: RUN_MS, maxBuffer: 64 * 1024 * 1024 });
    const outer = meta("rust");
    if (outer.status !== 0) wrong.push("cargo metadata over rust/ exited " + outer.status + ": " + lastLine(outer.stderr));
    else if (JSON.parse(outer.stdout).packages.some((p) => p.name === "kv_tier")) wrong.push("CloudCLI's workspace takes kv_tier in");
    if (own) {
      const inner = meta("rust/kv-tier");
      if (inner.status !== 0) wrong.push("cargo metadata over rust/kv-tier exited " + inner.status + ": " + lastLine(inner.stderr));
      else {
        const pkg = JSON.parse(inner.stdout).packages.find((p) => p.name === "kv_tier");
        bin = pkg?.targets.find((t) => t.kind.includes("bin") && t.name === "kvt-tinymodel");
        if (!bin) wrong.push("kv_tier has no bin target kvt-tinymodel");
        else if (!bin.src_path.endsWith("src/bin/kvt-tinymodel/main.rs")) wrong.push("kvt-tinymodel's source is " + bin.src_path);
      }
    }
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("rust/ excludes kv-tier and resolves without it; kv_tier (staticlib, rlib) resolves locked offline with bin kvt-tinymodel at " + path.relative(REPO, bin.src_path));
});