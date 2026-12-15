// kv_tier_standin.mjs — what the kv-tier stand-in cases share: where llama-chat's Qwen4 shard 1 is, where kvt-tinymodel is,
// a GGUF header reader (metadata with each value's raw bytes and file offset, tensor infos, the data offset), a tensor reader
// for F32 / F16 / Q4_0, a run of the tool that reports how many bytes it read (rchar), and a scratch folder of the case's own.
//
//   import { shardPath, toolPath, readGguf, runTool, readValues, sha256, makeScratch, removeScratch } from "../lib/kv_tier_standin.mjs";

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DROPIN = "/etc/systemd/system/llama-chat.service.d/thinking-off.conf";
export const LLAMA = "/opt/llama.cpp-b13084";
export const MIB = 1024 * 1024;

const SCALAR = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
const SCRATCH_PREFIX = path.join(os.tmpdir(), "case-kvt-");

// Qwen4's first shard, as the ExecStart of llama-chat's thinking-off.conf names it.
export function shardPath() {
  const text = fs.readFileSync(DROPIN, "utf8");
  const found = /--model\s+(\S+)/.exec(text) || /\s-m\s+(\S+)/.exec(text);
  if (!found) throw new Error(DROPIN + " names no --model");
  return found[1];
}

// The built tool: KVT_TINYMODEL_BIN when set, else the package's release target.
export function toolPath() {
  return process.env.KVT_TINYMODEL_BIN || path.join(REPO, "rust/kv-tier/target/release/kvt-tinymodel");
}

function scalarAt(buf, at, type) {
  switch (type) {
    case 0: return buf.readUInt8(at);
    case 1: return buf.readInt8(at);
    case 2: return buf.readUInt16LE(at);
    case 3: return buf.readInt16LE(at);
    case 4: return buf.readUInt32LE(at);
    case 5: return buf.readInt32LE(at);
    case 6: return buf.readFloatLE(at);
    case 7: return buf.readUInt8(at);
    case 10: return Number(buf.readBigUInt64LE(at));
    case 11: return Number(buf.readBigInt64LE(at));
    case 12: return buf.readDoubleLE(at);
    default: throw new Error("unknown GGUF scalar type " + type);
  }
}

// The GGUF header of a file: reads only as far as the tensor infos end.
export function readGguf(file, maxBytes = 256 * MIB) {
  const fd = fs.openSync(file, "r");
  let buf = Buffer.alloc(0);
  let pos = 0;
  const need = (n) => {
    while (pos + n > buf.length) {
      if (buf.length >= maxBytes) throw new Error(file + ": header longer than " + maxBytes + " bytes");
      const chunk = Buffer.alloc(4 * MIB);
      const got = fs.readSync(fd, chunk, 0, chunk.length, buf.length);
      if (!got) throw new Error(file + ": ends inside its header at byte " + buf.length);
      buf = Buffer.concat([buf, chunk.subarray(0, got)]);
    }
  };
  const num = (type) => { need(SCALAR[type]); const v = scalarAt(buf, pos, type); pos += SCALAR[type]; return v; };
  const str = () => { const n = num(10); need(n); const s = buf.toString("utf8", pos, pos + n); pos += n; return s; };
  try {
    need(4);
    if (buf.toString("latin1", 0, 4) !== "GGUF") throw new Error(file + " is not a GGUF file");
    pos = 4;
    const version = num(4);
    const nTensors = num(10);
    const nKv = num(10);
    const kv = new Map();
    for (let i = 0; i < nKv; i++) {
      const key = str();
      const type = num(4);
      const start = pos;
      const entry = { type, start };
      if (type === 8) entry.value = str();
      else if (type === 9) {
        entry.elemType = num(4);
        entry.n = num(10);
        if (entry.elemType === 8) for (let j = 0; j < entry.n; j++) str();
        else {
          need(SCALAR[entry.elemType] * entry.n);
          entry.values = [];
          for (let j = 0; j < entry.n; j++) entry.values.push(scalarAt(buf, pos + j * SCALAR[entry.elemType], entry.elemType));
          pos += SCALAR[entry.elemType] * entry.n;
        }
      } else entry.value = num(type);
      entry.raw = Buffer.from(buf.subarray(start, pos));
      kv.set(key, entry);
    }
    const tensors = [];
    for (let i = 0; i < nTensors; i++) {
      const name = str();
      const nd = num(4);
      const ne = [];
      for (let j = 0; j < nd; j++) ne.push(num(10));
      tensors.push({ name, ne, type: num(4), offset: num(10) });
    }
    const alignment = kv.get("general.alignment")?.value ?? 32;
    const headerEnd = pos;
    return { version, kv, tensors, headerEnd, alignment, dataOffset: Math.ceil(headerEnd / alignment) * alignment, head: buf.subarray(0, headerEnd) };
  } finally {
    fs.closeSync(fd);
  }
}

// Bytes a tensor takes: F32, F16 and Q4_0 only (null for any other type).
export function nbytes(t) {
  const n = t.ne.reduce((a, b) => a * b, 1);
  if (t.type === 0) return 4 * n;
  if (t.type === 1) return 2 * n;
  if (t.type === 2) return t.ne[0] % 32 ? null : (n / 32) * 18;
  return null;
}

function f16(h) {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

// The first `count` values of a tensor of a GGUF read by readGguf, as numbers.
export function readValues(file, g, t, count) {
  const fd = fs.openSync(file, "r");
  try {
    const want = Math.min(count, t.ne.reduce((a, b) => a * b, 1));
    const bytes = t.type === 0 ? 4 * want : t.type === 1 ? 2 * want : t.type === 2 ? Math.ceil(want / 32) * 18 : 0;
    if (!bytes) throw new Error(t.name + " has type " + t.type + ", not F32, F16 or Q4_0");
    const b = Buffer.alloc(bytes);
    fs.readSync(fd, b, 0, bytes, g.dataOffset + t.offset);
    const out = [];
    if (t.type === 0) for (let i = 0; i < want; i++) out.push(b.readFloatLE(4 * i));
    else if (t.type === 1) for (let i = 0; i < want; i++) out.push(f16(b.readUInt16LE(2 * i)));
    else for (let blk = 0; blk * 32 < want; blk++) {
      const d = f16(b.readUInt16LE(blk * 18));
      const q = [];
      for (let j = 0; j < 16; j++) q[j] = (b[blk * 18 + 2 + j] & 15) - 8;
      for (let j = 0; j < 16; j++) q[j + 16] = (b[blk * 18 + 2 + j] >> 4) - 8;
      for (const v of q) if (out.length < want) out.push(v * d);
    }
    return out;
  } finally {
    fs.closeSync(fd);
  }
}

// Runs kvt-tinymodel with args; rchar is every byte the tool (and its one bash parent) read.
export function runTool(args, timeoutMs = 150000) {
  const script = '"$@"; s=$?; echo "@@rchar $(grep ^rchar /proc/$$/io | cut -d" " -f2)" >&2; exit $s';
  const r = spawnSync("bash", ["-c", script, "kvt", toolPath(), ...args], { encoding: "utf8", timeout: timeoutMs, maxBuffer: 16 * MIB, stdio: ["ignore", "pipe", "pipe"] });
  const marker = /@@rchar (\d+)/.exec(r.stderr || "");
  return { status: r.error ? "error " + (r.error.code || r.error.message) : r.status, stdout: r.stdout || "", stderr: (r.stderr || "").replace(/@@rchar \d*\n?/, ""), rchar: marker ? Number(marker[1]) : null };
}

export const lastLine = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).pop() || "(nothing printed)";

export function sha256(file) {
  const h = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r");
  const b = Buffer.alloc(8 * MIB);
  try {
    for (let got; (got = fs.readSync(fd, b, 0, b.length, null)) > 0;) h.update(b.subarray(0, got));
  } finally {
    fs.closeSync(fd);
  }
  return h.digest("hex");
}

export const makeScratch = (label) => fs.mkdtempSync(SCRATCH_PREFIX + label + "-");
export function removeScratch(dir) {
  if (typeof dir === "string" && dir.startsWith(SCRATCH_PREFIX) && dir.length > SCRATCH_PREFIX.length) fs.rmSync(dir, { recursive: true, force: true });
}