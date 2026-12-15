// protects: deploy/llama-tier/build.sh, deploy/llama-tier/patches/
// writes: none
// The tier's build script as the design's interface B has it: bash -n parses it, it runs under set -euo pipefail, installs the five
// Vulkan tools with apt-get --no-install-recommends, fetches llama.cpp by the full pin hash at depth 1 into ~/.cache/llama-tier, resets
// and applies patches/*.patch with git am before cmake -G Ninja with GGML_VULKAN=ON LLAMA_KV_TIER=ON KV_TIER_LIB=<libkv_tier.a>, builds
// rust/kv-tier with ~/.cargo/bin/cargo --release --locked, installs into /opt/llama.cpp-b13313-kvtier chowned to lyphe, names
// llama-chat-tier (the unit's place) and names /opt/llama.cpp-b13084 on no line that writes. Read from disk, never run.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SCRIPT = path.join(REPO, "deploy/llama-tier/build.sh");
const PIN = "505128bff4ebd6af81fbc312b9fe8f02ede5e622";
const WRITES = /(^|[\s;&|(])(sudo\s+)?(rm|cp|mv|install|mkdir|chown|chmod|tee|ln|rsync|touch|truncate|dd)\s|>/;

runCase(async () => {
  if (!fs.existsSync(SCRIPT)) return broken("no deploy/llama-tier/build.sh");
  const text = fs.readFileSync(SCRIPT, "utf8");
  const code = text.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  const wrong = [];
  const syn = spawnSync("bash", ["-n", SCRIPT], { encoding: "utf8" });
  if (syn.status !== 0) wrong.push("bash -n: " + String(syn.stderr).trim().split("\n")[0]);
  if (!/^#!.*\bbash\b/.test(text)) wrong.push("no bash shebang");
  if (!/^\s*set -euo pipefail\b/m.test(code)) wrong.push("no set -euo pipefail");
  if (!fs.existsSync(path.join(REPO, "deploy/llama-tier/patches"))) wrong.push("no deploy/llama-tier/patches/ folder");
  const need = [
    [/apt-get\b[^\n]*install[^\n]*--no-install-recommends|--no-install-recommends[^\n]*install/, "apt-get install --no-install-recommends"],
    [/\blibvulkan-dev\b/, "libvulkan-dev"], [/\bglslc\b/, "glslc"], [/\bspirv-headers\b/, "spirv-headers"], [/\bninja-build\b/, "ninja-build"],
    [new RegExp(PIN), "the full pin hash"], [/--depth[ =]1\b/, "--depth 1"], [/\.cache\/llama-tier/, "~/.cache/llama-tier"],
    [/\breset\b[^\n]*--hard/, "a reset to the pin"], [/\bgit\b[^\n]*\bam\b/, "git am"], [/patches/, "the patches folder"],
    [/\.cargo\/bin\/cargo/, "~/.cargo/bin/cargo"], [/--release/, "--release"], [/--locked/, "--locked"], [/kv-tier\/Cargo\.toml/, "rust/kv-tier/Cargo.toml"],
    [/-G\s*"?Ninja/, "cmake -G Ninja"], [/GGML_VULKAN=ON/, "GGML_VULKAN=ON"], [/LLAMA_KV_TIER=ON/, "LLAMA_KV_TIER=ON"],
    [/KV_TIER_LIB=/, "KV_TIER_LIB="], [/libkv_tier\.a/, "libkv_tier.a"],
    [/\/opt\/llama\.cpp-b13313-kvtier/, "/opt/llama.cpp-b13313-kvtier"], [/\bchown\b/, "a chown"], [/\blyphe:lyphe\b|chown[^\n]*\blyphe\b/, "lyphe as the install's owner"],
  ];
  for (const [re, what] of need) if (!re.test(code)) wrong.push("never says " + what);
  if (!/llama-chat-tier/.test(text)) wrong.push("no place named for llama-chat-tier.service");
  const am = code.search(/\bgit\b[^\n]*\bam\b/);
  const cm = code.search(/-G\s*"?Ninja/);
  if (am >= 0 && cm >= 0 && am > cm) wrong.push("git am comes after cmake's configure");
  // A line that only names b13084 in a string or a guard (an echo, a case pattern, a >&2) writes nothing: quotes and fd moves are cut first.
  const old = code.split("\n").filter((l) => l.includes("llama.cpp-b13084") && WRITES.test(l.replace(/"[^"]*"|'[^']*'/g, '""').replace(/\d*>&\d+|\d*>\s*\/dev\/null/g, "")));
  for (const l of old) wrong.push("writes under b13084: " + l.trim().slice(0, 160));
  if (wrong.length) return broken(wrong.join("; "));
  return held("build.sh pins " + PIN.slice(0, 12) + " at depth 1, applies patches before a Vulkan+tier configure, builds the store --locked and installs only into the kvtier folder");
});
