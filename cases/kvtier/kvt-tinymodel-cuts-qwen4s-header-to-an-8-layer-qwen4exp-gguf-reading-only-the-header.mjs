// protects: rust/kv-tier/src/bin/kvt-tinymodel/, rust/kv-tier/Cargo.toml, cases/lib/kv_tier_standin.mjs
// writes: none
// kvt-tinymodel (ssd-context-store phase 2) makes a small random-weight qwen4exp stand-in from Qwen4's own GGUF header. Run over
// llama-chat's shard 1 with --layers 8 --experts 4 --seed 7 into the case's scratch folder, it must read no more than the header
// (plus 32 MiB of slack, measured as the tool's rchar), and its output must be: block_count 8, every per-layer array (the ones as
// long as the source block_count, 41) cut to its first 8 values, expert_count 4 and expert_used_count 1..4, no nextn, ple.* or
// split.* key, every other key byte-equal to the source's (the tokenizer above all; file_type, alignment, quantize.* and
// embedding_length_per_layer_input are left to the builder); tensors exactly the source's globals bar output.weight plus
// blk.0-7's bar the PLE tensors (blk.N.ple_*, which go with the PLE keys: llama.cpp refuses a file holding tensors it never asks for), the header's shapes with the expert dimension 4, each F32/F16/Q4_0 with Q4_0 only on rows of 32s and the experts
// Q4_0, every offset aligned to general.alignment and the file ending at the last tensor's padded end; norm weights all 1 and
// the embedding and expert weights not constant. The 600 MB ceiling and the llama.cpp load are the sibling case's.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { MIB, lastLine, makeScratch, nbytes, readGguf, readValues, removeScratch, runTool, shardPath, toolPath } from "../lib/kv_tier_standin.mjs";

const A = "qwen4exp.";
const LAYERS = 8;
const EXPERTS = 4;
const LEFT_TO_BUILDER = new Set([A + "block_count", A + "expert_count", A + "expert_used_count", A + "embedding_length_per_layer_input", "general.file_type", "general.alignment"]);
const isExpert = (name) => /_exps\.weight$|ffn_gate_inp\.weight$/.test(name);
const some = (list) => list.slice(0, 5).join(", ") + (list.length > 5 ? " and " + (list.length - 5) + " more" : "");

runCase(async () => {
  if (!fs.existsSync(toolPath())) return broken("no kvt-tinymodel at " + toolPath() + ": rust/kv-tier has built no such bin");
  const shard = shardPath();
  const src = readGguf(shard);
  const srcBlocks = src.kv.get(A + "block_count")?.value;
  const srcExperts = src.kv.get(A + "expert_count")?.value;
  const dir = makeScratch("cut");
  try {
    const out = path.join(dir, "standin.gguf");
    const run = runTool([shard, out, "--layers", String(LAYERS), "--experts", String(EXPERTS), "--seed", "7"]);
    if (run.status !== 0) return broken("kvt-tinymodel exited " + run.status + ": " + lastLine(run.stderr || run.stdout));
    const wrong = [];
    if (run.rchar === null) wrong.push("the tool's rchar could not be read");
    else if (run.rchar > src.headerEnd + 32 * MIB) wrong.push("it read " + (run.rchar / MIB).toFixed(1) + " MiB, past the " + (src.headerEnd / MIB).toFixed(1) + " MiB header and 32 MiB of slack");
    const g = readGguf(out);
    const val = (k) => g.kv.get(k)?.value;
    if (val("general.architecture") !== "qwen4exp") wrong.push("general.architecture is " + JSON.stringify(val("general.architecture")));
    if (val(A + "block_count") !== LAYERS) wrong.push("block_count is " + val(A + "block_count"));
    if (val(A + "expert_count") !== EXPERTS) wrong.push("expert_count is " + val(A + "expert_count"));
    const used = val(A + "expert_used_count");
    if (!(used >= 1 && used <= EXPERTS)) wrong.push("expert_used_count is " + used);
    const kept = [], dropped = [], changed = [], arrays = [];
    for (const [key, e] of src.kv) {
      const o = g.kv.get(key);
      if (key.startsWith("split.") || key.startsWith(A + "ple.") || /nextn/.test(key)) { if (o) kept.push(key); continue; }
      if (LEFT_TO_BUILDER.has(key) || key.startsWith("quantize.")) continue;
      if (e.type === 9 && e.n === srcBlocks && e.values) {
        if (!o || o.type !== 9 || o.elemType !== e.elemType || o.n !== LAYERS || o.values.some((x, i) => x !== e.values[i])) arrays.push(key + (o?.values ? "=" + JSON.stringify(o.values) : " missing"));
        continue;
      }
      if (!o) dropped.push(key);
      else if (o.type !== e.type || !o.raw.equals(e.raw)) changed.push(key);
    }
    if (kept.length) wrong.push("kept " + some(kept));
    if (dropped.length) wrong.push("dropped " + some(dropped));
    if (changed.length) wrong.push("changed " + some(changed));
    if (arrays.length) wrong.push("per-layer arrays not cut to the source's first " + LAYERS + ": " + some(arrays));
    const expected = new Map();
    for (const t of src.tensors) {
      const blk = /^blk\.(\d+)\./.exec(t.name);
      if (blk ? Number(blk[1]) >= LAYERS : t.name === "output.weight") continue;
      if (/^blk\.\d+\.ple_/.test(t.name) || /^(per_layer|ple)/.test(t.name)) continue; // the PLE group goes with its keys: the loader refuses unasked tensors
      expected.set(t.name, t.ne.map((d, i) => (isExpert(t.name) && i === t.ne.length - 1 && d === srcExperts ? EXPERTS : d)));
    }
    const got = new Map(g.tensors.map((t) => [t.name, t]));
    const missing = [...expected.keys()].filter((n) => !got.has(n));
    const extra = [...got.keys()].filter((n) => !expected.has(n));
    if (missing.length) wrong.push("tensors missing: " + some(missing));
    if (extra.length) wrong.push("tensors not wanted: " + some(extra));
    const shapes = [], types = [], aligned = [];
    for (const t of g.tensors) {
      const want = expected.get(t.name);
      if (want && want.join("x") !== t.ne.join("x")) shapes.push(t.name + " " + t.ne.join("x") + " (want " + want.join("x") + ")");
      if (![0, 1, 2].includes(t.type) || (t.type === 2 && t.ne[0] % 32) || (isExpert(t.name) && /_exps\./.test(t.name) && t.type !== 2)) types.push(t.name + " type " + t.type);
      if (t.offset % g.alignment) aligned.push(t.name + " at " + t.offset);
    }
    if (shapes.length) wrong.push("shapes: " + some(shapes));
    if (types.length) wrong.push("types: " + some(types));
    if (g.dataOffset % g.alignment || aligned.length) wrong.push("not aligned to " + g.alignment + ": " + some(aligned));
    let end = 0, prev = { end: 0 };
    for (const t of [...g.tensors].sort((a, b) => a.offset - b.offset)) {
      const size = nbytes(t);
      if (size === null) continue;
      if (t.offset < prev.end) wrong.push(t.name + " overlaps " + prev.name);
      prev = { name: t.name, end: t.offset + size };
      end = Math.max(end, g.dataOffset + t.offset + size);
    }
    const fileSize = fs.statSync(out).size;
    if (fileSize < end || fileSize > end + g.alignment) wrong.push("file is " + fileSize + " bytes, its last tensor ends at " + end);
    const notOne = g.tensors.filter((t) => /norm\.weight$/.test(t.name)).filter((t) => readValues(out, g, t, 1 << 20).some((v) => Math.abs(v - 1) > 1e-3)).map((t) => t.name);
    if (notOne.length) wrong.push("norm weights not 1: " + some(notOne));
    for (const name of ["token_embd.weight", "blk.0.ffn_up_exps.weight"]) {
      const t = got.get(name);
      if (t && [0, 1, 2].includes(t.type) && new Set(readValues(out, g, t, 4096)).size < 2) wrong.push(name + " is constant, not seeded random");
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("read " + (run.rchar / MIB).toFixed(1) + " MiB of a " + (src.headerEnd / MIB).toFixed(1) + " MiB header; " + g.tensors.length + " tensors, " + g.kv.size + " keys, block_count 8, expert_count 4 (used " + used + "), recurrent_layers " + JSON.stringify(val(A + "attention.recurrent_layers") ?? g.kv.get(A + "attention.recurrent_layers")?.values) + ", " + (fileSize / 1e6).toFixed(0) + " MB");
  } finally {
    removeScratch(dir);
  }
});