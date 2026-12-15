// protects: rust/kv-tier/src/bin/kvt-window/, cases/lib/kv_tier_window.mjs
// writes: none
// kvt-window depth speaks llama-server's API as section F says. Against a loopback stub of this case's own that tokenizes one code
// point per token and answers /completion with fixed timings (reading 1234.5, writing 56.7 tokens/s), a top-10 for every written
// token and the text " WRITTENBYSTUB": `depth --base <stub> --text FILE --steps 200,1500 --write 16 --needle` tokenizes FILE once,
// sends two /completion requests whose prompt is a token array (step 1 exactly 200 tokens) with cache_prompt true, temperature 0,
// n_probs 10 and n_predict 16; the last step's prompt leaves the file within its first 750 characters (the planted sentence) and ends
// with a question; and stdout holds one JSON line per step carrying its token count, both speeds, a 10-entry top list and the text
// (or tokens) written. Then `--steps 300` with no --write and no --needle tokenizes the file unchanged, sends exactly its first 300
// tokens with n_predict 64, and prints one line. kvt-window is built from the tree (cases/lib/kv_tier_window.mjs).

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { lastLine, windowBin } from "../lib/kv_tier_window.mjs";
import { makeScratch, removeScratch } from "../lib/kv_tier_standin.mjs";

const TEXT = Array.from({ length: 30 }, (_, i) => "Row " + String(i).padStart(2, "0") + " of the case text says the brown fox ran past the old mill by the river.").join("\n") + "\n";
const TAIL = TEXT.slice(-160);
const READ = 1234.5;
const WRITE = 56.7;
const WRITTEN = " WRITTENBYSTUB";
const TOP = [0.5, 0.2, 0.1, 0.05, 0.04, 0.03, 0.03, 0.02, 0.02, 0.01];

const cp = (s) => Array.from(s).map((c) => c.codePointAt(0));
const decode = (arr) => arr.map((x) => (typeof x === "number" ? String.fromCodePoint(x) : typeof x === "string" ? x : "")).join("");
const WRITTEN_IDS = cp(WRITTEN);

function stub() {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      let j = {};
      try { j = body ? JSON.parse(body) : {}; } catch { j = { unparsed: body }; }
      calls.push({ path: req.url, body: j });
      const send = (code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (req.url === "/health") return send(200, { status: "ok" });
      if (req.url === "/tokenize") {
        const ids = cp(String(j.content ?? ""));
        return send(200, { tokens: j.with_pieces ? ids.map((id) => ({ id, piece: String.fromCodePoint(id) })) : ids });
      }
      if (req.url === "/detokenize") return send(200, { content: decode(j.tokens || []) });
      if (req.url === "/completion") {
        const promptN = Array.isArray(j.prompt) ? j.prompt.length : String(j.prompt || "").length;
        const probs = WRITTEN_IDS.map((id) => ({
          id, token: String.fromCodePoint(id), bytes: [id], logprob: Math.log(TOP[0]), prob: TOP[0],
          top_logprobs: TOP.map((p, k) => ({ id: id + k, token: String.fromCodePoint(id + k), bytes: [id + k], logprob: Math.log(p) })),
          top_probs: TOP.map((p, k) => ({ id: id + k, token: String.fromCodePoint(id + k), bytes: [id + k], prob: p })),
        }));
        return send(200, {
          index: 0, content: WRITTEN, tokens: WRITTEN_IDS, id_slot: 0, stop: true, model: "stub", tokens_predicted: WRITTEN_IDS.length,
          tokens_evaluated: promptN, stop_type: "limit", truncated: false, tokens_cached: promptN + WRITTEN_IDS.length,
          timings: { cache_n: 0, prompt_n: promptN, prompt_ms: (promptN / READ) * 1000, prompt_per_token_ms: 1000 / READ, prompt_per_second: READ,
            predicted_n: WRITTEN_IDS.length, predicted_ms: (WRITTEN_IDS.length / WRITE) * 1000, predicted_per_token_ms: 1000 / WRITE, predicted_per_second: WRITE },
          completion_probabilities: probs,
        });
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

function walk(v, f) {
  f(v);
  if (Array.isArray(v)) v.forEach((x) => walk(x, f));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => walk(x, f));
}
const has = (v, pred) => { let hit = false; walk(v, (x) => { if (!hit && pred(x)) hit = true; }); return hit; };
const near = (want) => (x) => typeof x === "number" && Math.abs(x - want) < 0.05;

const jsonLines = (out) => out.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  try { const v = JSON.parse(l); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; }
}).filter(Boolean);

function sampling(b, n, label, wrong) {
  if (b.cache_prompt !== true) wrong.push(label + ": cache_prompt is " + JSON.stringify(b.cache_prompt));
  if (b.temperature !== 0) wrong.push(label + ": temperature is " + JSON.stringify(b.temperature));
  if (b.n_probs !== 10) wrong.push(label + ": n_probs is " + JSON.stringify(b.n_probs));
  if (b.n_predict !== n) wrong.push(label + ": n_predict is " + JSON.stringify(b.n_predict) + ", not " + n);
}

function carries(line, ns, label, wrong) {
  if (!has(line, (x) => ns.includes(x))) wrong.push(label + "'s line names no token count of " + ns.filter(Boolean).join(" or "));
  if (!has(line, near(READ))) wrong.push(label + "'s line lacks the reading speed " + READ);
  if (!has(line, near(WRITE))) wrong.push(label + "'s line lacks the writing speed " + WRITE);
  if (!has(line, (x) => Array.isArray(x) && x.length === 10)) wrong.push(label + "'s line holds no top-10");
  if (!has(line, (x) => (typeof x === "string" && x.includes("WRITTENBYSTUB")) || (Array.isArray(x) && x.length === WRITTEN_IDS.length && x.every((v, k) => v === WRITTEN_IDS[k])))) wrong.push(label + "'s line lacks what was written");
}

runCase(async () => {
  const got = windowBin();
  if (got.cannot) return cannotRun(got.cannot);
  if (got.broken) return broken(got.broken);
  const dir = makeScratch("depth");
  const s = await stub();
  try {
    const file = path.join(dir, "text.txt");
    fs.writeFileSync(file, TEXT);
    const wrong = [];

    const a = await runBin(got.bin, ["depth", "--base", s.base, "--text", file, "--steps", "200,1500", "--write", "16", "--needle"]);
    if (a.code !== 0) return broken("depth --needle exited " + a.code + ": " + lastLine(a.stderr || a.stdout));
    const tokA = s.calls.filter((c) => c.path === "/tokenize" && String(c.body.content || "").includes(TAIL));
    if (tokA.length !== 1) wrong.push("--needle run tokenized the file " + tokA.length + " times, not once");
    const compA = s.calls.filter((c) => c.path === "/completion");
    if (compA.length !== 2) wrong.push("--steps 200,1500 sent " + compA.length + " /completion requests");
    compA.forEach((c, k) => sampling(c.body, 16, "--needle step " + (k + 1), wrong));
    const p1 = compA[0]?.body.prompt;
    const p2 = compA[1]?.body.prompt;
    if (!(Array.isArray(p1) && p1.length === 200 && p1.every(Number.isInteger))) wrong.push("step 1's prompt is not a token array of 200 (" + (Array.isArray(p1) ? p1.length + " entries" : typeof p1) + ")");
    if (Array.isArray(p2)) {
      if (p2.length < 1350 || p2.length > 1800) wrong.push("the last step's prompt has " + p2.length + " entries for a step of 1500");
      const text = decode(p2);
      let i = 0;
      while (i < text.length && text[i] === TEXT[i]) i++;
      if (i >= 750) wrong.push("nothing is planted in the first 750 characters of the last step (it follows the file for " + i + ")");
      if (!text.slice(-300).includes("?")) wrong.push("the last step's prompt does not end with a question");
    } else if (compA.length > 1) wrong.push("the last step's prompt is not an array");
    const linesA = jsonLines(a.stdout);
    if (linesA.length !== 2) wrong.push("--steps 200,1500 printed " + linesA.length + " JSON lines");
    linesA.forEach((l, k) => carries(l, k === 0 ? [200] : [1500, Array.isArray(p2) ? p2.length : 1500], "--needle step " + (k + 1), wrong));

    s.calls.length = 0;
    const b = await runBin(got.bin, ["depth", "--base", s.base, "--text", file, "--steps", "300"]);
    if (b.code !== 0) return broken("depth --steps 300 exited " + b.code + ": " + lastLine(b.stderr || b.stdout));
    const tokB = s.calls.filter((c) => c.path === "/tokenize" && String(c.body.content || "").includes(TAIL));
    if (tokB.length !== 1) wrong.push("plain run tokenized the file " + tokB.length + " times");
    else if (tokB[0].body.content !== TEXT) wrong.push("without --needle the tokenized text is not the file as written");
    const compB = s.calls.filter((c) => c.path === "/completion");
    if (compB.length !== 1) wrong.push("--steps 300 sent " + compB.length + " /completion requests");
    else {
      sampling(compB[0].body, 64, "plain step", wrong);
      const want = cp(TEXT).slice(0, 300);
      const pb = compB[0].body.prompt;
      if (!(Array.isArray(pb) && pb.length === 300 && pb.every((v, k) => v === want[k]))) wrong.push("plain step's prompt is not the file's first 300 tokens");
    }
    const linesB = jsonLines(b.stdout);
    if (linesB.length !== 1) wrong.push("--steps 300 printed " + linesB.length + " JSON lines");
    linesB.forEach((l) => carries(l, [300], "plain step", wrong));

    if (wrong.length) return broken(wrong.join("; "));
    return held("tokenized once per run; steps 200/" + p2.length + " and 300 sent as token arrays (cache_prompt, temperature 0, n_probs 10, n_predict 16 / 64); needle planted and asked; one JSON line per step: " + JSON.stringify(linesA[0]).slice(0, 200));
  } finally {
    s.server.close();
    removeScratch(dir);
  }
});