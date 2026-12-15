// protects: rust/kv-tier/src/bin/kvt-window, deploy/llama-tier/llama-chat-tier.service, /opt/llama.cpp-b13313-kvtier
// writes: none
// kvt-window run --out <scratch> --plan -> every absolute path it names outside the scratch folder exists, every long flag
// it hands a tool of /opt/llama.cpp-b13313-kvtier is one that tool's --help lists, and every llama-server it names is on
// 127.0.0.1:18090, never llama-chat's 8090. CASE_KVT_WINDOW points the case at another binary (to show it can fail).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BIN = process.env.CASE_KVT_WINDOW || path.join(REPO, "rust/kv-tier/target/release/kvt-window");
const DIR = "/opt/llama.cpp-b13313-kvtier";
const ENV = { ...process.env, LD_LIBRARY_PATH: DIR };
const PATH_RE = /(?<![\w.$~-])\/(?:opt|home|etc|usr|sys|proc|var)\/[^\s"'`,;)\]}]+/g;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

runCase(async () => {
  if (!fs.existsSync(BIN)) return broken("no kvt-window at " + BIN);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "kvt-plan-"));
  try {
    const r = spawnSync(BIN, ["run", "--out", out, "--plan"], { encoding: "utf8", timeout: 60000 });
    if (r.status !== 0) return broken("kvt-window run --plan exited " + r.status + ": " + String(r.stderr || r.error || "").trim().slice(0, 300));
    const lines = String(r.stdout).replace(/\\\n/g, " ").split("\n");
    const wrong = [];
    const seen = new Set();
    for (const line of lines) for (let p of line.match(PATH_RE) || []) {
      p = p.replace(/[.:'"]+$/, "").split("=").pop();
      if (p.includes("*") || p.includes("<") || p.startsWith(out) || seen.has(p)) continue;
      seen.add(p);
      if (!fs.existsSync(p)) wrong.push("names a path that is not there: " + p);
    }
    const helps = new Map();
    let servers = 0, flags = 0;
    for (const line of lines) {
      const m = line.match(new RegExp(esc(DIR) + "/([\\w.-]+)"));
      if (!m) continue;
      const tool = m[1];
      const after = line.slice(line.indexOf(m[0]) + m[0].length);
      if (!helps.has(tool)) {
        const h = spawnSync(path.join(DIR, tool), ["--help"], { encoding: "utf8", env: ENV, timeout: 60000 });
        helps.set(tool, String(h.stdout || "") + String(h.stderr || ""));
      }
      const help = helps.get(tool);
      if (/--[a-z]/.test(help)) for (const w of after.split(/\s+/)) {
        const f = (w.match(/^--[a-z][a-z0-9-]*/) || [])[0];
        if (!f) continue;
        flags++;
        if (!new RegExp("(^|[\\s,])" + esc(f) + "(?![\\w-])", "m").test(help)) wrong.push(tool + " --help does not list " + f);
      }
      if (tool === "llama-server") {
        servers++;
        const ports = [...after.matchAll(/--port[ =](\d+)/g)].map((x) => x[1]);
        if (!ports.length) wrong.push("a llama-server line names no --port: " + line.trim().slice(0, 140));
        for (const p of ports) if (p !== "18090") wrong.push("a llama-server line listens on " + p + ", not 18090");
      }
    }
    if (!servers) wrong.push("the plan names no " + DIR + "/llama-server");
    if (wrong.length) return broken(wrong.slice(0, 8).join("; "));
    return held(seen.size + " paths exist, " + flags + " flags listed by their tools' --help, " + servers + " llama-server lines all on 18090");
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
