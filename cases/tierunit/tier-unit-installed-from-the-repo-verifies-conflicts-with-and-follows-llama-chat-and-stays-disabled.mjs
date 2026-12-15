// protects: deploy/llama-tier/llama-chat-tier.service, deploy/llama-tier/build.sh, /etc/systemd/system/llama-chat-tier.service
// writes: none
// llama-chat-tier.service installed by build.sh -> read /etc/systemd/system/llama-chat-tier.service against the repo's deploy/llama-tier copy, systemd-analyze verify it, systemctl show -p Conflicts -p After, is-enabled and is-active -> the two files are byte-identical, verify names no fault in it, llama-chat.service is in both Conflicts and After, is-enabled says disabled, and llama-chat and llama-chat-tier are never both active.
// Read only: systemd-analyze verify and systemctl show/is-enabled/is-active; nothing started or stopped.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = process.env.CASE_TIER_UNIT || path.join(REPO, "deploy/llama-tier/llama-chat-tier.service");
const INSTALLED = "/etc/systemd/system/llama-chat-tier.service";
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 60000 });
  return { code: r.status, out: String(r.stdout || "") + String(r.stderr || "") };
};

runCase(async () => {
  if (!fs.existsSync(INSTALLED)) return broken(INSTALLED + " is not installed");
  if (!fs.existsSync(SRC)) return broken("the repo's unit is missing: " + SRC);
  if (!fs.readFileSync(INSTALLED).equals(fs.readFileSync(SRC))) return broken("the installed unit differs from the repo's");
  const v = run("systemd-analyze", ["verify", INSTALLED]);
  const tierLines = v.out.split("\n").filter((l) => /llama-chat-tier/.test(l));
  if (v.code !== 0 || tierLines.length) return broken("systemd-analyze verify (exit " + v.code + "): " + (tierLines[0] || v.out.trim().split("\n").pop()));
  const s = run("systemctl", ["show", "-p", "Conflicts", "-p", "After", "-p", "LoadState", "llama-chat-tier"]).out;
  const prop = (k) => ((s.match(new RegExp("^" + k + "=(.*)$", "m")) || [])[1] || "").split(/\s+/).filter(Boolean);
  if (prop("LoadState")[0] !== "loaded") return broken("systemd's LoadState for llama-chat-tier is " + (prop("LoadState")[0] || "empty"));
  for (const k of ["Conflicts", "After"]) {
    if (!prop(k).includes("llama-chat.service")) return broken(k + " lacks llama-chat.service: " + prop(k).join(" "));
  }
  const en = run("systemctl", ["is-enabled", "llama-chat-tier"]).out.trim();
  if (en !== "disabled") return broken("is-enabled says " + en + ", not disabled");
  const t = run("systemctl", ["is-active", "llama-chat-tier"]).out.trim();
  const c = run("systemctl", ["is-active", "llama-chat"]).out.trim();
  if (t === "active" && c === "active") return broken("llama-chat and llama-chat-tier are both active: two copies of Qwen");
  return held("installed = repo, verify clean, llama-chat.service in Conflicts and After, disabled; tier " + t + ", llama-chat " + c);
});