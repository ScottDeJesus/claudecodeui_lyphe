// protects: rust/kv-tier/src/bin/kvt-window/report.rs, rust/kv-tier/src/bin/kvt-window/, cases/lib/kv_tier_window.mjs
// writes: none
// kvt-window table shows the finite mark (ssd-context-store phase 9). Over a results.jsonl of this case's own holding three depth
// records (65536 with "finite": true and a ten-entry top-10; 100000 with "finite": false and an empty top-10; 32768 written before the
// mark existed, no "finite" field and an empty top-10, the shape of results-run1.jsonl), `kvt-window table FILE` exits 0 and its depth
// table has a column headed finite whose cell for 65536 is not empty and differs from the cell for 100000 and the cell for 32768.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { lastLine, windowBin } from "../lib/kv_tier_window.mjs";
import { makeScratch, removeScratch } from "../lib/kv_tier_standin.mjs";

const top = Array.from({ length: 10 }, (_, k) => ({ id: 100 + k, token: "t" + k, prob: 0.1 }));
const base = { read_tps: 300.5, write_tps: 20.25, gtt_mib: 1234, mem_available_mib: 20000, written: [1, 2, 3], text: "abc", at_unix: 1765800000 };
const RECORDS = [
  { ...base, step: "7-depth", tokens: 65536, top10: top, finite: true },
  { ...base, step: "7-depth", tokens: 100000, top10: [], finite: false },
  { ...base, step: "4-depth", tokens: 32768, top10: [], unreadable_first_entry: "{\"top_logprobs\":[]}" },
];

runCase(async () => {
  const got = windowBin();
  if (got.cannot) return cannotRun(got.cannot);
  if (got.broken) return broken(got.broken);
  const dir = makeScratch("table");
  try {
    const file = path.join(dir, "results.jsonl");
    fs.writeFileSync(file, RECORDS.map((r) => JSON.stringify(r)).join("\n") + "\n");
    const r = spawnSync(got.bin, ["table", file], { encoding: "utf8", timeout: 60000 });
    if (r.error || r.status !== 0) return broken("table exited " + (r.error?.code || r.status) + ": " + lastLine(r.stderr || r.stdout));
    const lines = r.stdout.split("\n");
    const h = lines.findIndex((l) => l.trim().startsWith("|") && /finite/i.test(l));
    if (h < 0) return broken("the table has no column headed finite; header: " + (lines.find((l) => l.trim().startsWith("|")) || "(none)"));
    const cells = (l) => l.split("|").slice(1, -1).map((c) => c.trim());
    const col = cells(lines[h]).findIndex((c) => /finite/i.test(c));
    const rows = [];
    for (let i = h + 1; i < lines.length && lines[i].trim().startsWith("|"); i++) rows.push(cells(lines[i]));
    const cellFor = (n) => { const row = rows.find((c) => c.includes(String(n))); return row ? row[col] : undefined; };
    const t = cellFor(65536);
    const f = cellFor(100000);
    const o = cellFor(32768);
    const wrong = [];
    if (t === undefined || f === undefined || o === undefined) return broken("the depth rows are not all in the finite table: 65536 " + (t !== undefined) + ", 100000 " + (f !== undefined) + ", 32768 " + (o !== undefined));
    if (!t) wrong.push("the finite step's cell is empty");
    if (!f) wrong.push("the non-finite step's cell is empty");
    if (t === f) wrong.push("finite and non-finite steps show the same mark " + JSON.stringify(t));
    if (t === o) wrong.push("the old empty-top-10 step shows the finite mark " + JSON.stringify(t));
    if (wrong.length) return broken(wrong.join("; "));
    return held("finite column: 65536 " + JSON.stringify(t) + ", 100000 " + JSON.stringify(f) + ", old empty top-10 " + JSON.stringify(o));
  } finally {
    removeScratch(dir);
  }
});