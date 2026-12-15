// protects: /etc/systemd/system/llama-chat.service, /etc/systemd/system/llama-chat.service.d/thinking-off.conf
// writes: none
// The llama-chat unit and its thinking-off drop-in as installed -> read their ExecStart lines -> both carry --ctx-checkpoints N (N above 0) with --checkpoint-min-step 1024 and the same N, both keep --cache-ram 0, and GGML_VK_DISABLE_GDN_CHUNKED=1 stays.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (p) => { try { return fs.readFileSync(p.startsWith("/") ? p : path.join(ROOT, p), "utf8"); } catch { return ""; } };
runCase(async () => {
  const files = ["/etc/systemd/system/llama-chat.service", "/etc/systemd/system/llama-chat.service.d/thinking-off.conf"];
  const ns = [];
  for (const f of files) {
    const t = rd(f); if (!t) return broken(f + " unreadable");
    const m = t.match(/--ctx-checkpoints\s+(\d+)/); if (!m) return broken(f + " has no --ctx-checkpoints");
    if (+m[1] <= 0) return broken(f + " still has --ctx-checkpoints " + m[1]);
    if (!/--checkpoint-min-step\s+1024\b/.test(t)) return broken(f + " lacks --checkpoint-min-step 1024");
    if (!/--cache-ram\s+0\b/.test(t)) return broken(f + " lost --cache-ram 0");
    if (!/GGML_VK_DISABLE_GDN_CHUNKED=1/.test(rd(files[0]) + rd(files[1]))) return broken("GDN switch gone");
    ns.push(m[1]);
  }
  if (ns[0] !== ns[1]) return broken("counts differ: " + ns.join(" vs "));
  return held("both files carry checkpoints " + ns[0] + " with min-step 1024");
});
