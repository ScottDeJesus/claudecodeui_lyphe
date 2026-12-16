// protects: rust/kv-tier/src/bin/kvt-window/depth.rs, rust/kv-tier/src/bin/kvt-window/, cases/lib/kv_tier_window.mjs
// writes: none
// kvt-window depth marks every step "finite" and stops at the first that is not (ssd-context-store phase 9). Against a loopback stub
// of this case's own: --steps 100,200,300 where the first /completion's first token carries ten numeric probabilities and the second's
// carries them as null (how llama-server prints a probability that is not a number): stdout holds two JSON lines, the first
// "finite": true, the second "finite": false, and no third /completion is sent. Then --steps 100 against a reply whose first token's
// top list is empty: one line, "finite": false. kvt-window is built from the tree (cases/lib/kv_tier_window.mjs).

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { lastLine, windowBin } from "../lib/kv_tier_window.mjs";
import { makeScratch, removeScratch } from "../lib/kv_tier_standin.mjs";

const TEXT = Array.from({ length: 40 }, (_, i) => "Line " + String(i).padStart(2, "0") + " of the finite case: the kettle sang while the lantern burned low.").join("\n") + "\n";
const TOP = [0.5, 0.2, 0.1, 0.05, 0.04, 0.03, 0.03, 0.02, 0.02, 0.01];
const WRITTEN = [65, 66, 67, 68];

function reply(kind, promptN) {
  const probs = WRITTEN.map((id) => {
    const nan = kind === "null";
    const tops = kind === "empty" ? [] : TOP.map((p, k) => ({ id: id + k, token: String.fromCodePoint(id + k), bytes: [id + k], logprob: nan ? null : Math.log(p) }));
    return { id, token: String.fromCodePoint(id), bytes: [id], logprob: nan ? null : Math.log(TOP[0]), top_logprobs: tops };
  });
  return {
    index: 0, content: "ABCD", tokens: WRITTEN, id_slot: 0, stop: true, model: "stub", tokens_predicted: WRITTEN.length, tokens_evaluated: promptN,
    stop_type: "limit", truncated: false,
    timings: { prompt_n: promptN, prompt_ms: promptN, prompt_per_second: 1000, predicted_n: 4, predicted_ms: 100, predicted_per_second: 40 },
    completion_probabilities: probs,
  };
}

function stub(plan) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      let j = {};
      try { j = body ? JSON.parse(body) : {}; } catch { j = {}; }
      calls.push({ path: req.url, body: j });
      const send = (code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (req.url === "/health") return send(200, { status: "ok" });
      if (req.url === "/tokenize") return send(200, { tokens: Array.from(String(j.content ?? "")).map((c) => c.codePointAt(0)) });
      if (req.url === "/completion") {
        const n = calls.filter((c) => c.path === "/completion").length;
        const promptN = Array.isArray(j.prompt) ? j.prompt.length : 0;
        return send(200, reply(plan[Math.min(n - 1, plan.length - 1)], promptN));
      }
      return send(404, { error: { code: 404, message: "not found" } });
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, calls, base: "http://127.0.0.1:" + server.address().port })));
}

function runBin(bin, args, ms = 120000) {
  return new Promise((resolve) => {
    const c = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    c.stdout.on("data", (d) => { out += d; });
    c.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => c.kill("SIGKILL"), ms);
    c.on("error", (e) => { clearTimeout(t); resolve({ code: "error " + e.code, stdout: out, stderr: err }); });
    c.on("close", (code, sig) => { clearTimeout(t); resolve({ code: sig ? "signal " + sig : code, stdout: out, stderr: err }); });
  });
}

const jsonLines = (out) => out.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  try { const v = JSON.parse(l); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; }
}).filter(Boolean);

runCase(async () => {
  const got = windowBin();
  if (got.cannot) return cannotRun(got.cannot);
  if (got.broken) return broken(got.broken);
  const dir = makeScratch("finite");
  const a = await stub(["ok", "null", "ok"]);
  const b = await stub(["empty"]);
  try {
    const file = path.join(dir, "text.txt");
    fs.writeFileSync(file, TEXT);
    const wrong = [];
    const ra = await runBin(got.bin, ["depth", "--base", a.base, "--text", file, "--steps", "100,200,300", "--write", "4"]);
    const la = jsonLines(ra.stdout);
    const sentA = a.calls.filter((c) => c.path === "/completion").length;
    if (!la.length) return broken("depth --steps 100,200,300 printed no JSON line (exit " + ra.code + "): " + lastLine(ra.stderr || ra.stdout));
    if (la[0].finite !== true) wrong.push("the numeric step's line has finite " + JSON.stringify(la[0].finite));
    if (la.length < 2) wrong.push("the step whose probabilities are null printed no line (the step is not recorded)");
    else if (la[1].finite !== false) wrong.push("the null-probability step's line has finite " + JSON.stringify(la[1].finite));
    if (la.length > 2) wrong.push("depth printed " + la.length + " lines: it went on past the first step that is not finite");
    if (sentA !== 2) wrong.push("depth sent " + sentA + " /completion requests, not 2 (it stops at the first step that is not finite)");
    const rb = await runBin(got.bin, ["depth", "--base", b.base, "--text", file, "--steps", "100", "--write", "4"]);
    const lb = jsonLines(rb.stdout);
    if (lb.length !== 1) wrong.push("the empty-top-10 run printed " + lb.length + " lines (exit " + rb.code + ": " + lastLine(rb.stderr) + ")");
    else if (lb[0].finite !== false) wrong.push("an empty first-token top-10 reads finite " + JSON.stringify(lb[0].finite));
    if (wrong.length) return broken(wrong.join("; "));
    return held("numeric step finite true, null step finite false and the last request sent, empty top-10 finite false (exits " + ra.code + "/" + rb.code + ")");
  } finally {
    a.server.close();
    b.server.close();
    removeScratch(dir);
  }
});