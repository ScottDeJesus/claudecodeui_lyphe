// protects: docstore cloudcli row 'kv-tier — the SSD context store and the tiered llama.cpp build'
// writes: none
// The tier's manual row (ssd-context-store phase 2's docs): docstore search kv-tier finds the row titled 'kv-tier — the SSD context
// store and the tiered llama.cpp build', it governs rust/kv-tier and deploy/llama-tier, and its body carries a stand-in section (a
// heading naming the stand-in) that names kvt-tinymodel, its --layers, --experts and --seed flags and the stand-in's place,
// /home/data/llama/kv-tier/standin-qwen4exp-8l.gguf. Read through the docstore verbs, never written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const TITLE = "kv-tier — the SSD context store and the tiered llama.cpp build";
const HOME = process.env.HOME || os.homedir();
const DOCSTORE = [path.join(HOME, ".claude/scripts/docstore"), "docstore"].find((p) => !p.includes("/") || fs.existsSync(p));

function ask(args) {
  const r = spawnSync(DOCSTORE, args, { encoding: "utf8", timeout: 60000, maxBuffer: 32 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error("docstore " + args.join(" ") + " exited " + (r.error?.code || r.status) + ": " + String(r.stderr || "").trim().split("\n").pop());
  return JSON.parse(r.stdout);
}

runCase(async () => {
  const rows = ask(["search", "kv-tier"]).rows || [];
  const hit = rows.find((r) => r.title === TITLE);
  if (!hit) return broken("docstore search kv-tier finds no row titled " + JSON.stringify(TITLE) + " (" + rows.length + " rows: " + rows.slice(0, 3).map((r) => r.token + " " + r.title).join("; ") + ")");
  const row = ask(["get", hit.token]).row || {};
  const wrong = [];
  const governs = JSON.stringify(row.governs ?? "");
  for (const p of ["rust/kv-tier", "deploy/llama-tier"]) if (!governs.includes(p)) wrong.push(hit.token + " does not govern " + p);
  const body = String(row.body || "");
  const at = body.search(/^#+[^\n]*stand-?in/im);
  if (at < 0) wrong.push(hit.token + " has no stand-in heading");
  else {
    const rest = body.slice(at);
    const next = rest.slice(1).search(/^#{1,2} /m);
    const part = next < 0 ? rest : rest.slice(0, next + 1);
    for (const word of ["kvt-tinymodel", "--layers", "--experts", "--seed", "/home/data/llama/kv-tier/standin-qwen4exp-8l.gguf"]) if (!part.includes(word)) wrong.push("its stand-in section never names " + word);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(hit.token + " governs rust/kv-tier and deploy/llama-tier and its stand-in section names kvt-tinymodel, its flags and standin-qwen4exp-8l.gguf");
});