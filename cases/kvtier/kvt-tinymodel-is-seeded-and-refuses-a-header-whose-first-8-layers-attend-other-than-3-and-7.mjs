// protects: rust/kv-tier/src/bin/kvt-tinymodel/, cases/lib/kv_tier_standin.mjs
// writes: none
// kvt-tinymodel's weights are seeded: over llama-chat's Qwen4 shard 1 with --experts 2, two runs at --seed 11 write byte-identical
// files and a run at --seed 12 a different one. And it checks the attention layers from the header before it writes: over a
// header-only copy of shard 1 (the header's bytes, then a hole to the shard's size) whose per-layer arrays make layer 3 recurrent
// (attention.recurrent_layers[3] = 1, attention.compress_ratios[3] = 0), so the first 8 layers attend at 7 alone, it exits
// non-zero with a plain message (one that names an attention layer, never a Rust panic) and leaves no output GGUF.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { lastLine, makeScratch, readGguf, removeScratch, runTool, sha256, shardPath, toolPath } from "../lib/kv_tier_standin.mjs";

const A = "qwen4exp.attention.";
const ELEM = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };

runCase(async () => {
  if (!fs.existsSync(toolPath())) return broken("no kvt-tinymodel at " + toolPath() + ": rust/kv-tier has built no such bin");
  const shard = shardPath();
  const src = readGguf(shard);
  const dir = makeScratch("seed");
  try {
    const wrong = [];
    const hashes = [];
    for (const seed of ["11", "11", "12"]) {
      const out = path.join(dir, "seed.gguf");
      const run = runTool([shard, out, "--experts", "2", "--seed", seed]);
      if (run.status !== 0) return broken("--seed " + seed + " exited " + run.status + ": " + lastLine(run.stderr || run.stdout));
      hashes.push(sha256(out));
      fs.rmSync(out, { force: true });
    }
    if (hashes[0] !== hashes[1]) wrong.push("two runs at --seed 11 differ");
    if (hashes[0] === hashes[2]) wrong.push("--seed 12 wrote the same bytes as --seed 11");
    const head = Buffer.from(src.head);
    const recurrent = src.kv.get(A + "recurrent_layers");
    const compress = src.kv.get(A + "compress_ratios");
    if (!recurrent?.values || !compress?.values) return broken("shard 1 no longer carries attention.recurrent_layers and attention.compress_ratios to forge");
    const at = (e, i) => e.start + 12 + i * ELEM[e.elemType];
    head.writeUIntLE(1, at(recurrent, 3), ELEM[recurrent.elemType]);
    head.writeIntLE(0, at(compress, 3), ELEM[compress.elemType]);
    const forged = path.join(dir, "forged-00001-of-00002.gguf");
    fs.writeFileSync(forged, head);
    fs.truncateSync(forged, fs.statSync(shard).size);
    const refusedOut = path.join(dir, "refused.gguf");
    const run = runTool([forged, refusedOut]);
    const said = (run.stderr + "\n" + run.stdout).trim();
    if (run.status === 0) wrong.push("a header whose first 8 layers attend at 7 alone was accepted");
    else {
      if (/panicked at|RUST_BACKTRACE/.test(said)) wrong.push("it refused with a panic: " + lastLine(said));
      else if (!/attention|layer/i.test(said)) wrong.push("its refusal names no attention layer: " + JSON.stringify(lastLine(said)));
    }
    if (fs.existsSync(refusedOut) && fs.statSync(refusedOut).size > 0) wrong.push("the refused run left " + fs.statSync(refusedOut).size + " bytes at its output");
    if (wrong.length) return broken(wrong.join("; "));
    return held("--seed 11 twice " + hashes[0].slice(0, 12) + ", --seed 12 " + hashes[2].slice(0, 12) + "; the forged header refused with exit " + run.status + ": " + lastLine(said));
  } finally {
    removeScratch(dir);
  }
});