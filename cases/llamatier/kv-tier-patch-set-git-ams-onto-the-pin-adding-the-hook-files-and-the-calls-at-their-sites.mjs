// protects: deploy/llama-tier/patches, deploy/llama-tier/build.sh
// writes: none
// The patch set (ssd-context-store phase 6, interface C): every deploy/llama-tier/patches/*.patch is named NNNN-*.patch and is
// git format-patch output; a scratch clone sharing ~/.cache/llama-tier/src's objects, detached at the pin 1d6ca271, takes the set
// with git am in name order (as build.sh does); the result adds src/llama-kv-tier.h and src/llama-kv-tier.cpp (one of them includes
// kv_tier.h), touches the upstream files where a call must sit, and its added lines carry the three flags with their env names,
// option(LLAMA_KV_TIER ... OFF) with KV_TIER_LIB, the store calls the memory, context and graph need, the cut as a ggml_custom_4d,
// the host-pointer buffer, and a vk::DeviceLostError that ends through GGML_ABORT. Nothing but the case's scratch folder is written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PATCHES = path.join(REPO, "deploy/llama-tier/patches");
const PIN = "1d6ca271c632aba11d94a1246e1336da5986b678";
const CLONE = path.join(process.env.HOME || os.homedir(), ".cache/llama-tier/src");
const PREFIX = path.join(os.tmpdir(), "case-kvt-patches-");
const COMMITTER = { GIT_COMMITTER_NAME: "case", GIT_COMMITTER_EMAIL: "case@localhost" };
const TOUCHED = ["common/arg.cpp", "include/llama.h", "src/llama-context.cpp", "src/llama-kv-cache.cpp", "src/models/qwen4exp.cpp", "ggml/src/ggml-vulkan/ggml-vulkan.cpp"];
const ADDED_WORDS = ["--kv-tier-dir", "LLAMA_ARG_KV_TIER_DIR", "--kv-tier-pool-mib", "LLAMA_ARG_KV_TIER_POOL_MIB", "--kv-tier-lookahead", "LLAMA_ARG_KV_TIER_LOOKAHEAD",
  "KV_TIER_LIB", "kvt_open", "kvt_close", "kvt_begin", "kvt_map", "kvt_hint", "kvt_commit", "kvt_truncate", "kvt_clear", "kvt_chunk_groups",
  "kvt_lookahead_active", "kvt_stats_json", "kvt_last_error", "kvt_pool_base", "ggml_custom_4d", "ggml_backend_dev_buffer_from_host_ptr", "DeviceLostError"];
const last = (s) => String(s || "").trim().split("\n").pop();

function git(cwd, args, env = {}) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", timeout: 240000, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...env } });
  return { status: r.error ? r.error.code : r.status, out: String(r.stdout || ""), err: String(r.stderr || "") };
}

runCase(async () => {
  const names = fs.existsSync(PATCHES) ? fs.readdirSync(PATCHES).filter((n) => n.endsWith(".patch")).sort() : [];
  if (!names.length) return broken("deploy/llama-tier/patches holds no .patch file");
  const wrong = [];
  for (const n of names) {
    if (!/^\d{4}-[A-Za-z0-9][A-Za-z0-9._-]*\.patch$/.test(n)) wrong.push(n + " is not named NNNN-*.patch");
    if (!/^From [0-9a-f]{40} /.test(fs.readFileSync(path.join(PATCHES, n), "utf8").slice(0, 120))) wrong.push(n + " is not git format-patch output (no From <sha> line)");
  }
  if (git(CLONE, ["cat-file", "-e", PIN + "^{commit}"]).status !== 0) return cannotRun("the clone " + CLONE + " does not hold the pin: run deploy/llama-tier/build.sh");
  const dir = fs.mkdtempSync(PREFIX);
  try {
    const src = path.join(dir, "src");
    let r = git(dir, ["clone", "-q", "--shared", "--no-checkout", CLONE, src]);
    if (r.status !== 0) return cannotRun("git clone --shared failed: " + last(r.err));
    r = git(src, ["checkout", "-q", "--detach", PIN]);
    if (r.status !== 0) return cannotRun("checkout of the pin failed: " + last(r.err));
    for (const n of names) {
      r = git(src, ["am", "--quiet", path.join(PATCHES, n)], COMMITTER);
      if (r.status !== 0) return broken(n + " does not git am onto " + PIN.slice(0, 12) + ": " + last(r.err || r.out));
    }
    const added = git(src, ["diff", "--name-only", "--diff-filter=A", PIN, "HEAD"]).out.split("\n").filter(Boolean);
    const changed = git(src, ["diff", "--name-only", PIN, "HEAD"]).out.split("\n").filter(Boolean);
    for (const f of ["src/llama-kv-tier.h", "src/llama-kv-tier.cpp"]) if (!added.includes(f)) wrong.push("the set does not add " + f);
    const hook = ["src/llama-kv-tier.h", "src/llama-kv-tier.cpp"].map((f) => { try { return fs.readFileSync(path.join(src, f), "utf8"); } catch { return ""; } }).join("\n");
    if (!/#include\s*[<"][^>"]*kv_tier\.h[>"]/.test(hook)) wrong.push("neither hook file includes kv_tier.h");
    for (const f of TOUCHED) if (!changed.includes(f)) wrong.push("the set never touches " + f);
    const diff = git(src, ["diff", "-U0", PIN, "HEAD"]).out;
    const plus = diff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).join("\n");
    for (const w of ADDED_WORDS) if (!plus.includes(w)) wrong.push("no added line names " + w);
    if (!/^\+\s*option\s*\(\s*LLAMA_KV_TIER\b.*\bOFF\s*\)\s*$/m.test(plus)) wrong.push("no added option(LLAMA_KV_TIER ... OFF)");
    const vk = git(src, ["diff", "-U0", PIN, "HEAD", "--", "ggml/src/ggml-vulkan/ggml-vulkan.cpp"]).out;
    if (!/^\+.*GGML_ABORT/m.test(vk) || !/^\+.*DeviceLost/m.test(vk)) wrong.push("ggml-vulkan.cpp gains no GGML_ABORT naming the lost device");
    // a stand-in for kv_tier.h is allowed only as the LLAMA_KV_TIER=OFF stub; the tier build must take the repo's header
    const stubs = added.filter((f) => /typedef struct kvt_config/.test(fs.existsSync(path.join(src, f)) ? fs.readFileSync(path.join(src, f), "utf8") : ""));
    const hookH = fs.existsSync(path.join(src, "src/llama-kv-tier.h")) ? fs.readFileSync(path.join(src, "src/llama-kv-tier.h"), "utf8") + fs.readFileSync(path.join(src, "src/llama-kv-tier.cpp"), "utf8") : "";
    const onTakesRepo = /#if(def)?\s*\(?\s*(defined\s*\(\s*)?LLAMA_KV_TIER\b[\s\S]*?#include\s*"kv_tier\.h"[\s\S]*?#else[\s\S]*?#include\s*"llama-kv-tier-off\.h"/.test(hookH);
    for (const f of stubs) if (!/-off\.h$/.test(f) || !onTakesRepo) wrong.push("the set vendors a copy of kv_tier.h (" + f + ") instead of including the repo's in the tier build");
    if (wrong.length) return broken(wrong.join("; "));
    return held(names.length + " patches git am onto " + PIN.slice(0, 12) + ", adding the hook files and touching " + changed.length + " files: " + changed.join(", "));
  } finally {
    if (dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});
