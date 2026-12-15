// The C ABI of the SSD context store (ssd-context-store, phase 1: the store): rust/kv-tier/include/kv_tier.h holds every line
// interface A lists — typedefs, config fields, prototypes and their comments — compared with runs of whitespace collapsed, and the
// library built by cargo build --release --locked --lib defines each of the header's sixteen kvt_ functions (nm: T) in
// target/release/libkv_tier.a, the archive libllama links. The build writes only the crate's own target/.
//
// protects: rust/kv-tier/include/kv_tier.h, rust/kv-tier/src, rust/kv-tier/Cargo.toml, rust/kv-tier/Cargo.lock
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
const BUILD_MS = 240000;

// Interface A's header lines, as the design spells them.
const DESIGN = [
  "typedef struct kvt_store kvt_store;",
  "typedef struct kvt_config {",
  "const char * dir;          // backing-file folder, O_DIRECT-capable (ext4); a tmpfs is refused",
  "const char * name;         // file <dir>/<name>.kvt, created fresh at open (mode 0600), unlinked at close",
  "uint32_t n_layers;         // tiered layers in graph order (qwen4exp: 10)",
  "uint32_t row_bytes_k;      // one cell's K row in one layer (1024)",
  "uint32_t row_bytes_v;      // (1024)",
  "uint32_t cells_per_block;  // 4; cells_per_block * row bytes must be a multiple of 4096",
  "uint32_t n_cells;          // the context's cells (524288)",
  "uint32_t n_ring;           // write-ring slots: 2 * (n_ubatch / 4 + 2)",
  "uint32_t n_slots;          // pool slots per layer, ring included",
  "uint32_t cut_blocks_max;   // distinct blocks one row-list group can need: n_group * (top_k / 4 + 1) = 8 * 513 for qwen4exp",
  "uint32_t hint_blocks_max;  // 512",
  "uint32_t queue_depth;      // io_uring entries, 128",
  "uint32_t lookahead;        // 0 off, 1 on, 2 ab (alternate every 32 committed tokens)",
  "} kvt_config;",
  "kvt_store *  kvt_open(const kvt_config * cfg, char * err, size_t err_len);  // NULL and a message on refusal, e.g. a pool under the floor (n_ring + cut_blocks_max + hint_blocks_max slots per layer), named in MiB",
  "void         kvt_close(kvt_store * s);",
  "void *       kvt_pool_base(kvt_store * s, size_t * bytes);                 // one 2 MiB-aligned region holding every layer's K and V slots",
  "void *       kvt_pool_k(kvt_store * s, uint32_t layer);                    // row r at + r * row_bytes_k; slot i is rows 4i..4i+3",
  "void *       kvt_pool_v(kvt_store * s, uint32_t layer);",
  "int32_t      kvt_rows(const kvt_store * s);                                // n_slots * cells_per_block, the row count of every tiered K and V tensor",
  "int          kvt_begin(kvt_store * s, const int32_t * cells, uint32_t n, int32_t * rows_out);   // the step's new cells to ring rows, identical in every layer; waits for a write still out on a ring slot it reuses",
  "int          kvt_map(kvt_store * s, uint32_t layer, const int32_t * cells, uint32_t n, int32_t * rows_out);   // a row list (negative entries are padding and pass through) to pool rows; returns when every block is resident",
  "int          kvt_hint(kvt_store * s, uint32_t layer, const int32_t * cells, uint32_t n);   // starts reads and returns at once",
  "int          kvt_commit(kvt_store * s, uint64_t step_us);                  // after the step's compute: writes completed ring blocks behind",
  "int          kvt_truncate(kvt_store * s, int32_t cell0);                   // cells >= cell0 are gone; a partial block becomes the ring's tail",
  "int          kvt_clear(kvt_store * s);",
  "int          kvt_lookahead_active(const kvt_store * s);                    // asked by the graph builder each step",
  "uint32_t     kvt_chunk_groups(const kvt_store * s, uint32_t n_groups);    // row-list groups one cut can always hold, 1..n_groups",
  "int          kvt_stats_json(const kvt_store * s, char * buf, size_t len);  // the stats line below",
  "const char * kvt_last_error(const kvt_store * s);",
];
const norm = (line) => line.trim().replace(/\s+/g, " ");
const FUNCTIONS = DESIGN.map((l) => /\b(kvt_[a-z_]+)\(/.exec(l)).filter(Boolean).map((m) => m[1]);
const lastLine = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).pop() || "(nothing on stderr)";

function findCargo() {
  const home = path.join(process.env.HOME || os.homedir(), ".cargo", "bin", "cargo");
  const onPath = (process.env.PATH || "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, "cargo"));
  return [home, ...onPath].find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } }) || null;
}

runCase(async () => {
  const wrong = [];
  let header = null;
  try { header = fs.readFileSync(path.join(CRATE, "include", "kv_tier.h"), "utf8"); }
  catch (error) { wrong.push("rust/kv-tier/include/kv_tier.h cannot be read (" + (error.code || error.message) + ")"); }
  if (header !== null) {
    const have = new Set(header.split("\n").map(norm));
    const missing = DESIGN.filter((l) => !have.has(norm(l)));
    if (missing.length) wrong.push(missing.length + " of interface A's " + DESIGN.length + " header lines are not in kv_tier.h, first: " + JSON.stringify(norm(missing[0])));
  }
  const cargo = findCargo();
  if (!cargo) wrong.push("no cargo in ~/.cargo/bin or on PATH");
  else if (fs.existsSync(path.join(CRATE, "Cargo.toml"))) {
    const build = spawnSync(cargo, ["build", "--release", "--locked", "--lib"], { cwd: CRATE, encoding: "utf8", timeout: BUILD_MS,
      env: { ...process.env, CARGO_TARGET_DIR: TARGET }, maxBuffer: 64 * 1024 * 1024 });
    if (build.status !== 0) wrong.push("cargo build --release --locked --lib exited " + build.status + ": " + lastLine(build.stderr || build.error?.message));
    else {
      const nm = spawnSync("nm", ["-g", "--defined-only", path.join(TARGET, "release", "libkv_tier.a")], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
      if (nm.status !== 0) wrong.push("nm over libkv_tier.a exited " + nm.status + ": " + lastLine(nm.stderr || nm.error?.message));
      else {
        const defined = new Set(nm.stdout.split("\n").map((l) => /\sT\s+(\S+)$/.exec(l)).filter(Boolean).map((m) => m[1]));
        const absent = FUNCTIONS.filter((f) => !defined.has(f));
        if (absent.length) wrong.push("libkv_tier.a defines no " + absent.join(", "));
      }
    }
  } else wrong.push("rust/kv-tier/Cargo.toml is not there to build");
  if (wrong.length) return broken(wrong.join("; "));
  return held("kv_tier.h holds all " + DESIGN.length + " lines of interface A and libkv_tier.a defines all " + FUNCTIONS.length + " kvt_ functions");
});
