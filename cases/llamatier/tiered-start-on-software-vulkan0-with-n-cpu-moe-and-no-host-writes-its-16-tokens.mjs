// protects: deploy/llama-tier/patches, deploy/llama-tier/build.sh, /opt/llama.cpp-b13396-kvtier
// writes: none
// With llama-chat running, the tiered start of the stand-in on Mesa's software Vulkan0 alone (-dev Vulkan0 -ngl 99 -c 4096 -b 512 -ub 512 --flash-attn on --kv-unified, tier pool 80 MiB, -n 16 --temp 0) with --n-cpu-moe 4 --no-host added, the unit's mixed placement -> loads with `Flash Attention over K/V rows enabled`, writes its tokens and exits 0, with no assert, no abort and no Radeon named.
// Read only for the box: one llama-completion of the stand-in on llvmpipe (system RAM, never the Radeon); its backing file sits in a
// scratch folder under /home/data/llama/kv-tier that the case removes.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { preflight, softDeviceCheck, run, tierArgs, withTierDir, judgeTieredStart } from "../lib/kv_tier_soft_vk.mjs";

const MORE = ["--n-cpu-moe", "4", "--no-host"];

runCase(async () => {
  const why = preflight("llama-completion") || softDeviceCheck();
  if (why) return cannotRun(why);
  return withTierDir(async (dir) => {
    const [ok, words] = judgeTieredStart(run("llama-completion", tierArgs(dir, "soft", MORE), "soft"));
    return ok ? held("tiered start on llvmpipe Vulkan0" + (MORE.length ? " with " + MORE.join(" ") : "") + ": " + words)
              : broken("tiered start on llvmpipe Vulkan0" + (MORE.length ? " with " + MORE.join(" ") : "") + ": " + words);
  });
});