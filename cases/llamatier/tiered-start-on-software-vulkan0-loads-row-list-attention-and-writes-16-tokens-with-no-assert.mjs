// protects: deploy/llama-tier/patches, deploy/llama-tier/build.sh, /opt/llama.cpp-b13313-kvtier
// writes: none
// With llama-chat running and the tier build installed, llama-completion from /opt/llama.cpp-b13313-kvtier on the stand-in, on Mesa's software Vulkan0 alone (lvp ICD, GGML_VK_VISIBLE_DEVICES=0), with -dev Vulkan0 -ngl 99 -c 4096 -b 512 -ub 512 --flash-attn on --kv-unified --kv-tier-dir <scratch> --kv-tier-pool-mib 80 -n 16 --temp 0 -> loads with `Flash Attention over K/V rows enabled`, writes its tokens and exits 0, with no assert, no abort and no Radeon named.
// Read only for the box: one llama-completion of the stand-in on llvmpipe (system RAM, never the Radeon); its backing file sits in a
// scratch folder under /home/data/llama/kv-tier that the case removes.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { preflight, softDeviceCheck, run, tierArgs, withTierDir, judgeTieredStart } from "../lib/kv_tier_soft_vk.mjs";

const MORE = [];

runCase(async () => {
  const why = preflight("llama-completion") || softDeviceCheck();
  if (why) return cannotRun(why);
  return withTierDir(async (dir) => {
    const [ok, words] = judgeTieredStart(run("llama-completion", tierArgs(dir, "soft", MORE), "soft"));
    return ok ? held("tiered start on llvmpipe Vulkan0" + (MORE.length ? " with " + MORE.join(" ") : "") + ": " + words)
              : broken("tiered start on llvmpipe Vulkan0" + (MORE.length ? " with " + MORE.join(" ") : "") + ": " + words);
  });
});