// protects: rust/kv-tier/src/bin/kvt-window/
// writes: none
// The tier's manual row documents kvt-window: docstore search kv-tier finds the row titled "kv-tier — the SSD context store and
// the tiered llama.cpp build", and its body, from where it first names kvt-window, names depth with --steps and --needle, run with
// --out and --plan, and has a sentence saying depth is how llama-chat-tier (the tier unit) is measured. Read-only.

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { lastLine } from "../lib/kv_tier_window.mjs";

const TITLE = "kv-tier — the SSD context store and the tiered llama.cpp build";

function docstore(args) {
  for (const cmd of ["docstore", path.join(os.homedir(), ".claude/scripts/docstore"), path.join(os.homedir(), ".local/bin/docstore")]) {
    const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
    if (r.error?.code === "ENOENT") continue;
    return r;
  }
  return null;
}

runCase(async () => {
  const s = docstore(["search", "kv-tier"]);
  if (!s) return cannotRun("no docstore CLI on PATH or in ~/.claude/scripts");
  if (s.status !== 0) return cannotRun("docstore search exited " + s.status + ": " + lastLine(s.stderr));
  const rows = JSON.parse(s.stdout).rows || [];
  const more = docstore(["search", "kvt-window"]);
  if (more && more.status === 0) for (const r of JSON.parse(more.stdout).rows || []) if (!rows.some((x) => x.token === r.token)) rows.push(r);
  // The docstore splits a long row into parts titled "<title> — <section>": read the row and every part.
  const parts = rows.filter((r) => String(r.title || "").startsWith("kv-tier — the SSD context store"));
  if (!parts.length) return broken("docstore search kv-tier finds no row titled " + TITLE);
  const row = { token: parts.map((p) => p.token).join("+") };
  let body = "";
  for (const p of parts) {
    const g = docstore(["get", p.token]);
    if (g.status !== 0) return cannotRun("docstore get " + p.token + " exited " + g.status + ": " + lastLine(g.stderr));
    body += "\n" + String(JSON.parse(g.stdout).row?.body || "");
  }
  const start = body.search(/kvt-window/);
  if (start < 0) return broken(row.token + " never names kvt-window");
  const sec = body.slice(start);
  const wrong = [];
  if (!/\bdepth\b/.test(sec)) wrong.push("no depth");
  if (!/--steps/.test(sec)) wrong.push("no --steps");
  if (!/--needle/.test(sec)) wrong.push("no --needle");
  if (!/--out/.test(sec)) wrong.push("no run --out");
  if (!/--plan/.test(sec)) wrong.push("no --plan");
  const sentences = sec.split(/(?<=[.!?])\s+|\n/);
  if (!sentences.some((x) => /depth/.test(x) && /(llama-chat-tier|tier unit|tier's unit|the unit)/i.test(x))) wrong.push("no sentence says depth measures llama-chat-tier");
  if (wrong.length) return broken(row.token + "'s kvt-window section: " + wrong.join("; "));
  return held(row.token + " documents kvt-window depth (--steps, --needle), run (--out, --plan), and depth as the tier unit's measure");
});