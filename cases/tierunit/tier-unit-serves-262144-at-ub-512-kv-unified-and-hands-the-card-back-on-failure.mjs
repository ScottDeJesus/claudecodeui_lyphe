// protects: deploy/llama-tier/llama-chat-tier.service, deploy/llama-tier/build.sh, /etc/systemd/system/llama-chat-tier.service
// writes: none
// deploy/llama-tier/llama-chat-tier.service in the repo and installed (byte-identical) -> its Description names 262,144, its ExecStart carries --ctx-size 262144, -ub 512 and --kv-unified and no 524288, its -ub table totals 13,118.01 MiB, [Unit] holds Conflicts= and OnFailure=llama-chat.service, systemctl show lists llama-chat.service in OnFailure and Conflicts, and is-enabled says disabled.
// Read only: the two unit files, systemctl show and is-enabled; nothing started, stopped or enabled.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = process.env.CASE_TIER_UNIT || path.join(REPO, "deploy/llama-tier/llama-chat-tier.service");
const INSTALLED = "/etc/systemd/system/llama-chat-tier.service";
const sh = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 30000 }); return String(r.stdout || "") + String(r.stderr || ""); };

runCase(async () => {
  if (!fs.existsSync(SRC)) return broken("the repo's unit is missing: " + SRC);
  const text = fs.readFileSync(SRC, "utf8");
  const unitSec = (text.split(/^\[/m).find((s) => s.startsWith("Unit]")) || "");
  const exec = ((text.replace(/\\\n/g, " ").match(/^ExecStart=(.*)$/m) || [])[1] || "");
  const wrong = [];
  const desc = (unitSec.match(/^Description=(.*)$/m) || [])[1] || "";
  if (!/262,?144/.test(desc) || /524,?288/.test(desc)) wrong.push("Description does not name 262,144 alone: " + desc);
  if (!/^Conflicts=.*\bllama-chat\.service\b/m.test(unitSec)) wrong.push("[Unit] has no Conflicts=llama-chat.service");
  if (!/^OnFailure=.*\bllama-chat\.service\b/m.test(unitSec)) wrong.push("[Unit] has no OnFailure=llama-chat.service");
  if (!/--ctx-size 262144\b/.test(exec)) wrong.push("ExecStart lacks --ctx-size 262144: " + ((exec.match(/--ctx-size \S+/) || ["no --ctx-size"])[0]));
  if (!/(^|\s)-ub 512(\s|$)/.test(exec)) wrong.push("ExecStart lacks -ub 512: " + ((exec.match(/(^|\s)-ub \S+/) || ["no -ub"])[0].trim()));
  if (!/--kv-unified\b/.test(exec)) wrong.push("ExecStart lacks --kv-unified");
  if (/524288/.test(exec)) wrong.push("ExecStart still names 524288");
  if (!/13,?118\.01/.test(text)) wrong.push("the -ub table does not carry the 262,144 total 13,118.01 MiB");
  if (!fs.existsSync(INSTALLED)) wrong.push(INSTALLED + " is not installed");
  else {
    if (!fs.readFileSync(INSTALLED).equals(fs.readFileSync(SRC))) wrong.push("the installed unit differs from the repo's");
    const s = sh("systemctl", ["show", "-p", "OnFailure", "-p", "Conflicts", "llama-chat-tier"]);
    for (const k of ["OnFailure", "Conflicts"]) {
      const v = (s.match(new RegExp("^" + k + "=(.*)$", "m")) || [])[1] || "";
      if (!v.split(/\s+/).includes("llama-chat.service")) wrong.push("systemctl show " + k + "=" + v);
    }
    const en = sh("systemctl", ["is-enabled", "llama-chat-tier"]).trim();
    if (en !== "disabled") wrong.push("is-enabled says " + en);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("262,144 at -ub 512, unified, OnFailure and Conflicts on llama-chat.service, installed = repo, disabled");
});