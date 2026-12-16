// protects: rust/kv-tier/src/bin/kvt-window/
// writes: none
// MAN-746, the kv-tier manual row, describes kvt-window's gated sequence (ssd-context-store phase 9): the row and its parts, read from
// where the body first names kvt-window, name both gates with `kvt-window: gate failed` and `kvt-window: gates passed`, results-run<N>
// (results.jsonl moved aside), the finite mark, /opt/llama.cpp-b13084 (llama-chat's build as the base of comparison),
// LLAMA_KV_ROWS_DISABLE, and 131,072 (or 131072) as the deepest step. Read-only.

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { lastLine } from "../lib/kv_tier_window.mjs";

function docstore(args) {
  for (const cmd of ["docstore", path.join(os.homedir(), ".claude/scripts/docstore"), path.join(os.homedir(), ".local/bin/docstore")]) {
    const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
    if (r.error?.code === "ENOENT") continue;
    return r;
  }
  return null;
}

runCase(async () => {
  const s = docstore(["search", "kvt-window"]);
  if (!s) return cannotRun("no docstore CLI on PATH or in ~/.claude/scripts");
  if (s.status !== 0) return cannotRun("docstore search exited " + s.status + ": " + lastLine(s.stderr));
  const rows = (JSON.parse(s.stdout).rows || []).filter((r) => String(r.title || "").startsWith("kv-tier — the SSD context store"));
  if (!rows.some((r) => r.token === "MAN-746")) rows.unshift({ token: "MAN-746" });
  let body = "";
  for (const p of rows) {
    const g = docstore(["get", p.token]);
    if (!g || g.status !== 0) { if (p.token === "MAN-746") return broken("docstore get MAN-746 exited " + g?.status + ": " + lastLine(g?.stderr)); continue; }
    body += "\n" + String(JSON.parse(g.stdout).row?.body || "");
  }
  const start = body.search(/kvt-window/);
  if (start < 0) return broken("MAN-746 never names kvt-window");
  const sec = body.slice(start);
  const want = [
    ["gate failed", /kvt-window: gate failed/],
    ["gates passed", /kvt-window: gates passed/],
    ["results-run<N>", /results-run/],
    ["the finite mark", /finite/],
    ["/opt/llama.cpp-b13084", /llama\.cpp-b13084/],
    ["LLAMA_KV_ROWS_DISABLE", /LLAMA_KV_ROWS_DISABLE/],
    ["131,072", /131,?072/],
  ];
  const missing = want.filter(([, re]) => !re.test(sec)).map(([n]) => n);
  if (missing.length) return broken("MAN-746's kvt-window section lacks: " + missing.join(", "));
  return held("MAN-746 (" + rows.map((r) => r.token).join("+") + ") names the gates, both messages, results-run, finite, b13084, rows-off and 131,072");
});