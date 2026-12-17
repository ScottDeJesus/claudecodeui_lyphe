// protects: deploy/llama-tier/build.sh, /opt/llama.cpp-b13396-kvtier
// writes: none
// The installed tier build (interface B): with LD_LIBRARY_PATH at its folder, as the tier unit will run it, llama-server --version says
// 13396 and --list-devices lists Vulkan0 as the Radeon (no model loaded); llama-server, llama-completion and llama-perplexity sit beside
// libllama, libggml-base, a libggml-cpu backend and libggml-vulkan (ggml loads its backends from the binary's folder, as in b13084);
// the folder is lyphe's; and ldd finds every library, none from /opt/llama.cpp-b13084.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const DIR = "/opt/llama.cpp-b13396-kvtier";
const OLD = "/opt/llama.cpp-b13084";
const ENV = { ...process.env, LD_LIBRARY_PATH: DIR };
const lastLine = (s) => String(s || "").trim().split("\n").pop();

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", env: ENV, timeout: 90000, maxBuffer: 16 * 1024 * 1024 });
  return { status: r.error ? r.error.code : r.status, out: String(r.stdout || "") + "\n" + String(r.stderr || "") };
}

runCase(async () => {
  const server = path.join(DIR, "llama-server");
  if (!fs.existsSync(server)) return broken("no " + server + ": the tier build is not installed");
  const wrong = [];
  const names = fs.readdirSync(DIR);
  for (const bin of ["llama-server", "llama-completion", "llama-perplexity"]) if (!names.includes(bin)) wrong.push("no " + bin + " in " + DIR);
  const libs = [[/^libllama\.so/, "libllama.so"], [/^libggml-base\.so/, "libggml-base.so"], [/^libggml-cpu.*\.so/, "a libggml-cpu backend"], [/^libggml-vulkan\.so/, "libggml-vulkan.so"]];
  for (const [re, what] of libs) if (!names.some((n) => re.test(n))) wrong.push("no " + what + " beside llama-server");
  const owner = spawnSync("stat", ["-c", "%U", DIR], { encoding: "utf8" }).stdout.trim();
  if (owner !== "lyphe") wrong.push(DIR + " is owned by " + owner);
  const ver = run(server, ["--version"]);
  const vline = (ver.out.match(/version:\s*[^\n]*/) || [""])[0].trim();
  if (!/\b13396\b/.test(vline)) wrong.push("--version says " + JSON.stringify(vline || lastLine(ver.out)));
  const dev = run(server, ["--list-devices"]);
  const vk = (dev.out.match(/^\s*Vulkan0\b[^\n]*/m) || [""])[0].trim();
  if (!vk) wrong.push("--list-devices lists no Vulkan0 (exit " + dev.status + ": " + lastLine(dev.out) + ")");
  else if (!/Radeon|AMD/i.test(vk)) wrong.push("Vulkan0 is not the Radeon: " + vk);
  for (const l of run("ldd", [server]).out.split("\n")) {
    if (/not found/.test(l)) wrong.push("ldd: " + l.trim());
    if (l.includes(OLD)) wrong.push("ldd resolves from b13084: " + l.trim());
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(vline + "; " + vk + "; " + names.filter((n) => /^lib(llama|ggml)/.test(n)).length + " llama/ggml libraries beside the binaries, none from b13084");
});
