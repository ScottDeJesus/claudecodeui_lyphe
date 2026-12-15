// protects: deploy/llama-tier/patches, /opt/llama.cpp-b13313-kvtier
// writes: none
// The tier's flags as the installed build holds them (interface C): llama-server, llama-completion and llama-perplexity --help, run
// with LD_LIBRARY_PATH at the install as the unit runs them, list --kv-tier-dir with LLAMA_ARG_KV_TIER_DIR, --kv-tier-pool-mib with
// LLAMA_ARG_KV_TIER_POOL_MIB and its default 400, and --kv-tier-lookahead with LLAMA_ARG_KV_TIER_LOOKAHEAD naming off, on and ab;
// llama-completion --kv-tier-lookahead sideways is refused at parsing, naming the flag, and loads no model. No model is loaded.

import { spawnSync } from "node:child_process";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const DIR = "/opt/llama.cpp-b13313-kvtier";
const ENV = { ...process.env, LD_LIBRARY_PATH: DIR };
const last = (s) => String(s || "").trim().split("\n").pop();

function run(bin, args) {
  const r = spawnSync(path.join(DIR, bin), args, { cwd: DIR, env: ENV, encoding: "utf8", timeout: 60000, maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  return { status: r.error ? r.error.code : r.status, out: String(r.stdout || "") + "\n" + String(r.stderr || "") };
}

// The help block of one flag: from its line to the next line that starts an option.
function block(text, flag) {
  const at = text.search(new RegExp("(^|[\\s,])" + flag.replace(/-/g, "\\-") + "\\b", "m"));
  if (at < 0) return null;
  const rest = text.slice(at + 1);
  const next = rest.search(/\n-{1,2}[A-Za-z]/);
  return next < 0 ? rest : rest.slice(0, next);
}

runCase(async () => {
  const wrong = [];
  for (const bin of ["llama-server", "llama-completion", "llama-perplexity"]) {
    const h = run(bin, ["--help"]);
    if (h.status !== 0) { wrong.push(bin + " --help exited " + h.status + ": " + last(h.out)); continue; }
    const dir = block(h.out, "--kv-tier-dir");
    const pool = block(h.out, "--kv-tier-pool-mib");
    const look = block(h.out, "--kv-tier-lookahead");
    if (!dir || !dir.includes("LLAMA_ARG_KV_TIER_DIR")) wrong.push(bin + " --help has no --kv-tier-dir with LLAMA_ARG_KV_TIER_DIR");
    if (!pool || !pool.includes("LLAMA_ARG_KV_TIER_POOL_MIB") || !/\b400\b/.test(pool)) wrong.push(bin + " --help has no --kv-tier-pool-mib with LLAMA_ARG_KV_TIER_POOL_MIB and default 400");
    if (!look || !look.includes("LLAMA_ARG_KV_TIER_LOOKAHEAD") || !/\boff\b/.test(look) || !/\bon\b/.test(look) || !/\bab\b/.test(look)) wrong.push(bin + " --help has no --kv-tier-lookahead with LLAMA_ARG_KV_TIER_LOOKAHEAD naming off, on and ab");
  }
  const bad = run("llama-completion", ["--kv-tier-lookahead", "sideways", "-m", "/nonexistent/none.gguf", "-dev", "none", "-ngl", "0", "-n", "1", "-p", "x"]);
  if (bad.status === 0) wrong.push("--kv-tier-lookahead sideways was accepted");
  else if (/invalid argument:?\s*--kv-tier-lookahead/i.test(bad.out)) wrong.push("--kv-tier-lookahead is an unknown argument: " + last(bad.out));
  else if (/llama_model_load|failed to load model|loading model/i.test(bad.out)) wrong.push("sideways reached the model load instead of being refused at parsing: " + last(bad.out));
  else if (!/kv-tier-lookahead/.test(bad.out)) wrong.push("the refusal of sideways never names --kv-tier-lookahead: " + last(bad.out));
  if (wrong.length) return broken(wrong.join("; "));
  return held("three tools list the kv-tier flags with env names and defaults; sideways refused: " + last(bad.out).slice(0, 160));
});
