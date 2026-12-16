// protects: docstore MAN-434, docstore package cloudcli:rust/kv-tier, deploy/llama-tier/llama-chat-tier.service
// writes: none
// The docstore as this phase leaves it -> docstore get MAN-434 and every row of cloudcli:rust/kv-tier -> MAN-434 names llama-chat-tier, both directions of the switch (systemctl start llama-chat-tier stops llama-chat, systemctl start llama-chat stops the tier), the three --kv-tier flags, the 262,144 context and the -ub rule with its 256 MiB margin, and one kv-tier row carries the unit's section (llama-chat-tier.service, Conflicts=llama-chat.service, -ub).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runCase, held, broken } from "../lib/case.mjs";

const OWN = path.join(os.homedir(), ".claude/scripts/docstore");
const DS = fs.existsSync(OWN) ? OWN : "docstore";
function ds(...args) {
  const r = spawnSync(DS, args, { encoding: "utf8", timeout: 30000 });
  if (r.status !== 0) throw new Error("docstore " + args.join(" ") + " exited " + r.status + ": " + String(r.stderr || "").trim());
  return JSON.parse(r.stdout);
}
const body = (token) => { const row = ds("get", token).row || {}; return (row.title || "") + "\n" + (row.body || ""); };

runCase(async () => {
  const man = body("MAN-434");
  const need = [
    [/llama-chat-tier/, "the tier unit's name"],
    [/systemctl start llama-chat-tier/, "starting the tier (which stops llama-chat)"],
    [/systemctl start llama-chat(?!-)/, "starting llama-chat (which stops the tier)"],
    [/--kv-tier-dir/, "--kv-tier-dir"], [/--kv-tier-pool-mib/, "--kv-tier-pool-mib"], [/--kv-tier-lookahead/, "--kv-tier-lookahead"],
    [/262[,.]?144/, "the 262,144 context"], [/(-ub|ubatch)/i, "the -ub rule"], [/256\s*MiB/, "the rule's 256 MiB margin"],
  ];
  for (const [re, what] of need) if (!re.test(man)) return broken("MAN-434 does not name " + what);
  const rows = ds("list", "cloudcli:rust/kv-tier").rows || [];
  const hit = rows.find((r) => { const b = body(r.token); return /llama-chat-tier\.service/.test(b) && /Conflicts=llama-chat\.service/.test(b) && /(-ub|ubatch)/i.test(b); });
  if (!hit) return broken("no row of cloudcli:rust/kv-tier (" + rows.length + " rows) has the unit's section (llama-chat-tier.service, Conflicts=llama-chat.service, -ub)");
  return held("MAN-434 names the tier switch, flags and -ub rule; " + hit.token + " carries the unit's section");
});