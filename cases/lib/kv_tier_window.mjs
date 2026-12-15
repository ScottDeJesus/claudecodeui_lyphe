// kv_tier_window.mjs — what the kvt-window cases share: cargo, the kv_tier package's metadata, and kvt-window built from the
// tree as it stands (cargo build --release --locked --offline --bin kvt-window, with the bin's required features if it names any).
// KVT_WINDOW_BIN, when set, names a binary to use instead of building.
//
//   import { REPO, PKG, findCargo, metadata, windowBin, lastLine } from "../lib/kv_tier_window.mjs";

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const PKG = path.join(REPO, "rust/kv-tier");
const MIB = 1024 * 1024;

export const lastLine = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).pop() || "(nothing printed)";

export function findCargo() {
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  if (process.env.CARGO_HOME) dirs.push(path.join(process.env.CARGO_HOME, "bin"));
  dirs.push(path.join(process.env.HOME || os.homedir(), ".cargo", "bin"));
  return dirs.map((d) => path.join(d, "cargo")).find((f) => {
    try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; }
  }) || null;
}

// The kv_tier package as cargo metadata --locked --offline --no-deps resolves it; throws with cargo's last line.
export function metadata(cargo) {
  const r = spawnSync(cargo, ["metadata", "--locked", "--offline", "--format-version", "1", "--no-deps", "--manifest-path", path.join(PKG, "Cargo.toml")],
    { cwd: PKG, encoding: "utf8", timeout: 90000, maxBuffer: 64 * MIB });
  if (r.error || r.status !== 0) throw new Error("cargo metadata --locked --offline over rust/kv-tier exited " + (r.error?.code || r.status) + ": " + lastLine(r.stderr));
  return JSON.parse(r.stdout).packages.find((p) => p.name === "kv_tier") || null;
}

// { bin } built from the tree, or { broken } / { cannot } with the reason.
export function windowBin() {
  const given = process.env.KVT_WINDOW_BIN;
  if (given) return fs.existsSync(given) ? { bin: given } : { broken: "KVT_WINDOW_BIN " + given + " does not exist" };
  const cargo = findCargo();
  if (!cargo) return { cannot: "no cargo on PATH, in $CARGO_HOME/bin or in $HOME/.cargo/bin" };
  let pkg;
  try { pkg = metadata(cargo); } catch (e) { return { broken: e.message }; }
  const target = pkg?.targets.find((t) => t.kind.includes("bin") && t.name === "kvt-window");
  if (!target) return { broken: "kv_tier has no bin target kvt-window" };
  const args = ["build", "--release", "--locked", "--offline", "--bin", "kvt-window", "--manifest-path", path.join(PKG, "Cargo.toml")];
  const features = target["required-features"] || [];
  if (features.length) args.push("--features", features.join(","));
  const r = spawnSync(cargo, args, { cwd: PKG, encoding: "utf8", timeout: 900000, maxBuffer: 64 * MIB });
  if (r.error || r.status !== 0) return { broken: "cargo build --bin kvt-window exited " + (r.error?.code || r.status) + ": " + lastLine(r.stderr) };
  const bin = path.join(PKG, "target/release/kvt-window");
  return fs.existsSync(bin) ? { bin } : { broken: "cargo built no " + bin };
}