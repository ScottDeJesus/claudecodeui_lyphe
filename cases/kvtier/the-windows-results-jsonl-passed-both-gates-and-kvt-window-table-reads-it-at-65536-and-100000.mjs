// protects: rust/kv-tier/src/bin/kvt-window, /home/data/llama/kv-tier/window/results.jsonl
// writes: none
// The window's record: /home/data/llama/kv-tier/window/results.jsonl is JSON lines, holds a 3-gate-qwen record, no record with
// gate_failed true, and kvt-window table (built from the tree by the suite's lib) exits 0 on it printing rows at 65,536 and 100,000.
// CASE_WINDOW_RESULTS points the case at another file (to show it can fail).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { windowBin, lastLine } from "../lib/kv_tier_window.mjs";

const RESULTS = process.env.CASE_WINDOW_RESULTS || "/home/data/llama/kv-tier/window/results.jsonl";

runCase(async () => {
  if (!fs.existsSync(RESULTS)) return broken("no window results at " + RESULTS);
  const lines = fs.readFileSync(RESULTS, "utf8").split("\n").filter((l) => l.trim());
  const wrong = [];
  const rows = [];
  lines.forEach((l, i) => { try { rows.push(JSON.parse(l)); } catch { wrong.push("line " + (i + 1) + " is not JSON"); } });
  if (!lines.some((l) => l.includes("3-gate-qwen") && !l.includes("gate_failed"))) wrong.push("no passed 3-gate-qwen record");
  const failed = rows.filter((r) => JSON.stringify(r).includes('"gate_failed":true'));
  if (failed.length) wrong.push("a gate failed: " + JSON.stringify(failed[0]).slice(0, 200));
  const b = windowBin();
  if (b.cannot) return cannotRun(b.cannot);
  if (b.broken) return broken(b.broken);
  const t = spawnSync(b.bin, ["table", RESULTS], { encoding: "utf8", timeout: 60000 });
  if (t.status !== 0) wrong.push("kvt-window table exited " + t.status + ": " + lastLine(t.stderr));
  const out = String(t.stdout || "");
  if (!/65,?536/.test(out)) wrong.push("the table prints no 65,536 row");
  if (!/100,?000/.test(out)) wrong.push("the table prints no 100,000 row");
  if (wrong.length) return broken(wrong.join("; "));
  return held(lines.length + " results, both gates passed, kvt-window table reads 65,536 and 100,000");
});