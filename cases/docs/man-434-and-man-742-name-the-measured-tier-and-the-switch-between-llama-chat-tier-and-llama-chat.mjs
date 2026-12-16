// protects: deploy/llama-tier/llama-chat-tier.service, server/modules/self-hosted/qwen-colab-endpoint.ts
// writes: none
// docstore get MAN-434 and MAN-742 after the window -> MAN-434 names llama-chat-tier at 262,144, a measured speed for the tier and both
// switch lines (sudo systemctl start llama-chat-tier / sudo systemctl start llama-chat); MAN-742 names llama-chat-tier, the switch and the
// served-window read (/v1/models n_ctx). Read through the docstore verb, never written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const DOOR = ["/home/lyphe/.claude/scripts/docstore", "/home/lyphe/.claude/scripts/docstore"].find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } });
const get = (token) => { const r = spawnSync(DOOR, ["get", token], { encoding: "utf8", timeout: 30000 }); return { code: r.status, text: String(r.stdout || "") }; };

runCase(async () => {
  if (!DOOR) return cannotRun("no docstore door found");
  const a = get("MAN-434"), b = get("MAN-742");
  if (a.code !== 0 || b.code !== 0) return cannotRun("docstore get exited " + a.code + "/" + b.code);
  const wrong = [];
  const need434 = [[/llama-chat-tier/, "llama-chat-tier"], [/262,?144/, "262,144"], [/systemctl start llama-chat-tier/, "sudo systemctl start llama-chat-tier"],
    [/systemctl start llama-chat(?![-\w])/, "sudo systemctl start llama-chat"], [/(ms per token|ms\/token|tokens? (a|per) second|tok\/s|t\/s)/i, "a measured speed"]];
  for (const [re, what] of need434) if (!re.test(a.text)) wrong.push("MAN-434 never names " + what);
  const need742 = [[/llama-chat-tier/, "llama-chat-tier"], [/systemctl start llama-chat-tier/, "the switch to the tier"], [/n_ctx/, "the served window (n_ctx)"]];
  for (const [re, what] of need742) if (!re.test(b.text)) wrong.push("MAN-742 never names " + what);
  if (wrong.length) return broken(wrong.join("; "));
  return held("MAN-434 carries the tier at 262,144, a measured speed and both switch lines; MAN-742 the tier, the switch and n_ctx");
});