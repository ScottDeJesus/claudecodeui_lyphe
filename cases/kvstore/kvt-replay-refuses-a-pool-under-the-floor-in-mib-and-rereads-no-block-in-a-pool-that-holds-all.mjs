// kvt-replay drives the store's real path (ssd-context-store, phase 1: the store). Over a synthetic picks dump the case writes —
// the spike's format, per layer per step: int32 step, int32 layer, int32 count, then count block numbers; 64 steps, 10 layers,
// 256 cells (64 blocks), every block picked in every layer at step 0 and 8 seeded picks after — in a fresh folder on /home
// (the store refuses a tmpfs): a 1 MiB pool is refused with the floor named in MiB and no table line; two pools 8 and 16 MiB
// over that floor print one line each in tools/ssdtier.cpp's shape, and since every block fits, no block is read twice:
// blocks read per token p90 0 and mean at most 10 (640 reads at most over 64 steps); the backing file is unlinked at close.
// The release binary is built into the crate's own target/; the case's folder is removed when it ends.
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
const BUILD_MS = 200000;
const RUN_MS = 30000;
const STEPS = 64;
const LAYERS = [3, 7, 11, 15, 19, 23, 27, 31, 35, 39];
const BLOCKS = 64;
const CELLS = BLOCKS * 4;
const PICKS = 8;
const PREFIX = "kvt-replay-case-";
const TABLE = /blocks read per token:?\s*mean\s+([\d.]+)\s+p90\s+(\d+)\s+max\s+(\d+)[\s\S]*?ms per token:?\s*mean\s+[\d.]+\s+median\s+[\d.]+\s+p90\s+[\d.]+\s+p99\s+[\d.]+\s+max\s+[\d.]+[\s\S]*?slowest/i;

const lastLine = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).pop() || "(nothing printed)";

function findCargo() {
  const home = path.join(process.env.HOME || os.homedir(), ".cargo", "bin", "cargo");
  const onPath = (process.env.PATH || "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, "cargo"));
  return [home, ...onPath].find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } }) || null;
}

/** The dump: step 0 names every block in every layer, later steps 8 distinct seeded blocks. */
function dump() {
  const parts = [];
  let x = 2463534242;
  const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; };
  for (let step = 0; step < STEPS; step++) {
    for (const layer of LAYERS) {
      let blocks;
      if (step === 0) blocks = Array.from({ length: BLOCKS }, (_, b) => b);
      else { const set = new Set(); while (set.size < PICKS) set.add(next() % BLOCKS); blocks = [...set]; }
      const buf = Buffer.alloc((3 + blocks.length) * 4);
      buf.writeInt32LE(step, 0); buf.writeInt32LE(layer, 4); buf.writeInt32LE(blocks.length, 8);
      blocks.forEach((b, i) => buf.writeInt32LE(b, 12 + 4 * i));
      parts.push(buf);
    }
  }
  return Buffer.concat(parts);
}

runCase(async () => {
  const cargo = findCargo();
  if (!cargo) return broken("no cargo in ~/.cargo/bin or on PATH");
  if (!fs.existsSync(path.join(CRATE, "Cargo.toml"))) return broken("rust/kv-tier/Cargo.toml is not there to build");
  const build = spawnSync(cargo, ["build", "--release", "--locked", "--bin", "kvt-replay"], { cwd: CRATE, encoding: "utf8", timeout: BUILD_MS,
    env: { ...process.env, CARGO_TARGET_DIR: TARGET }, maxBuffer: 64 * 1024 * 1024 });
  if (build.status !== 0) return broken("cargo build --release --locked --bin kvt-replay exited " + build.status + ": " + lastLine(build.stderr || build.error?.message));
  const bin = path.join(TARGET, "release", "kvt-replay");
  const base = path.join(os.homedir(), ".cache");
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, PREFIX));
  try {
    const picks = path.join(dir, "picks.bin");
    const store = path.join(dir, "store");
    fs.mkdirSync(store);
    fs.writeFileSync(picks, dump());
    const run = (pools) => {
      const r = spawnSync(bin, [picks, store, String(CELLS), ...pools.map(String)], { encoding: "utf8", timeout: RUN_MS, maxBuffer: 16 * 1024 * 1024 });
      const text = (r.stdout || "") + "\n" + (r.stderr || "");
      return { status: r.status, error: r.error, text, rows: text.split("\n").map((l) => TABLE.exec(l)).filter(Boolean) };
    };
    const wrong = [];
    const tiny = run([1]);
    if (tiny.error) return broken("kvt-replay would not run (" + (tiny.error.code || tiny.error.message) + ")");
    if (tiny.rows.length) wrong.push("a 1 MiB pool printed a table line instead of a refusal");
    const named = [...tiny.text.matchAll(/(\d+(?:\.\d+)?)\s*MiB/g)].map((m) => Number(m[1]));
    if (!named.length) return broken("a 1 MiB pool was not refused with the floor named in MiB (exit " + tiny.status + ": " + lastLine(tiny.text) + ")");
    const floor = Math.ceil(Math.max(...named));
    const pools = [floor + 8, floor + 16];
    const fits = run(pools);
    if (fits.status !== 0) wrong.push("pools " + pools.join(" and ") + " MiB exited " + fits.status + ": " + lastLine(fits.text));
    if (fits.rows.length !== pools.length) wrong.push(pools.length + " pools printed " + fits.rows.length + " ssdtier-shaped lines");
    fits.rows.forEach((m, i) => {
      if (Number(m[2]) !== 0 || Number(m[1]) > BLOCKS * LAYERS.length / STEPS)
        wrong.push("pool " + pools[i] + " MiB holds every block yet read mean " + m[1] + " p90 " + m[2] + " max " + m[3] + " blocks per token");
    });
    const left = fs.readdirSync(store).filter((f) => f.endsWith(".kvt"));
    if (left.length) wrong.push("the backing file was left behind: " + left.join(", "));
    if (wrong.length) return broken(wrong.join("; "));
    return held("1 MiB refused naming the floor (" + floor + " MiB); pools " + pools.join(", ") + " MiB printed " +
      fits.rows.map((m) => "mean " + m[1] + " p90 " + m[2] + " max " + m[3]).join(" / ") + " blocks per token; no .kvt left");
  } finally {
    if (path.dirname(dir) === base && path.basename(dir).startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});
