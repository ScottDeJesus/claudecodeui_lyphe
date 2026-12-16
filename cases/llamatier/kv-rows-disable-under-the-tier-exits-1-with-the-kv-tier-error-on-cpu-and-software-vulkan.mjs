// protects: deploy/llama-tier/patches, deploy/llama-tier/build.sh, /opt/llama.cpp-b13313-kvtier
// writes: none
// With the tier build installed, the same tiered start of the stand-in with LLAMA_KV_ROWS_DISABLE=1, once on the CPU (-dev none -ngl 0) and once on Mesa's software Vulkan0 alone -> each ends exit 1 with a kv-tier error line naming LLAMA_KV_ROWS_DISABLE, never a signal, an assert or qwen4exp.cpp's abort.
// Read only for the box: two refused starts of the stand-in, on the CPU and on llvmpipe (never the Radeon); scratch tier folders removed.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { preflight, softDeviceCheck, run, tierArgs, withTierDir, abortLine, tail } from "../lib/kv_tier_soft_vk.mjs";

function judge(label, r) {
  if (r.timedOut) return label + ": did not end within its limit";
  const a = abortLine(r.out);
  if (r.signal || a) return label + ": ended " + (r.signal || "exit " + r.code) + " at: " + (a || tail(r.stderr));
  const line = r.out.split("\n").find((l) => /kv-tier/i.test(l) && /LLAMA_KV_ROWS_DISABLE/.test(l));
  if (r.code !== 1) return label + ": exit " + r.code + " (1 wanted)" + (line ? "" : ", no kv-tier line naming the switch") + ": " + tail(r.stderr);
  if (!line) return label + ": exit 1 but no kv-tier error line naming LLAMA_KV_ROWS_DISABLE: " + tail(r.stderr);
  return "";
}

runCase(async () => {
  const why = preflight("llama-completion");
  if (why) return cannotRun(why);
  const env = { LLAMA_KV_ROWS_DISABLE: "1" };
  const cpu = await withTierDir(async (dir) => judge("CPU", run("llama-completion", tierArgs(dir, "cpu"), "cpu", env, 180000)));
  if (cpu) return broken(cpu);
  const soft = softDeviceCheck();
  if (soft) return cannotRun("the CPU start was refused by name; the software Vulkan0 half cannot run: " + soft);
  const vk = await withTierDir(async (dir) => judge("llvmpipe Vulkan0", run("llama-completion", tierArgs(dir, "soft"), "soft", env, 180000)));
  if (vk) return broken(vk);
  return held("LLAMA_KV_ROWS_DISABLE=1 under the tier: exit 1 with the kv-tier error naming the switch, on the CPU and on llvmpipe Vulkan0, no assert");
});