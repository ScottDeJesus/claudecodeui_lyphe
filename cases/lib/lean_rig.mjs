// lean_rig.mjs — the rig the lean-context cases share: the built service started on a scratch port with a scratch store dir and a
// scratch echo listener as its one upstream, a raw HTTP door to it, and the request bodies a CLI would send.
//
//   const svc = await startService(t, { label: "x" });     // svc.port, svc.store, svc.upstream.seen, svc.out(), svc.lines()
//   const res = await request(svc, "POST", "/c/chat/v1/messages", { body, headers });   // { status, headers, body: Buffer }
//   const { A, B, ... } = conv();                         // two bodies: A (turn 1 finished) and B (turn 2 finished too)
//
// It binds 127.0.0.1 only and writes only under the kit's scratch folder, removed when the case ends.

import { spawn } from "node:child_process";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { scratchDir } from "./scratch.mjs";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const BINARY = path.join(REPO, "rust/target/release/lean-context");
export const J = JSON.stringify;
export const SECRET = "sk-ant-SECRET-KEY-123";
const READY_TRIES = 200;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/** An echo upstream: records each request (method, url, headers, body bytes) and answers 200 JSON with a usage block. */
export async function startUpstream(t) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(J({ type: "message", usage: { input_tokens: 11, cache_read_input_tokens: 22, cache_creation_input_tokens: 33, output_tokens: 44 } }));
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.defer(() => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }));
  return { origin: `http://127.0.0.1:${server.address().port}`, seen };
}

/** Start the built binary. Rejects with its exit when it dies before answering /health. */
export async function startService(t, { label, upstreams, env = {} }) {
  const dir = await scratchDir(t, label);
  const upstream = await startUpstream(t);
  const port = await freePort();
  const store = path.join(dir, "store");
  const child = spawn(BINARY, [], {
    env: { PATH: process.env.PATH, HOME: dir, LEAN_CONTEXT_ADDR: `127.0.0.1:${port}`, LEAN_CONTEXT_UPSTREAMS: upstreams ?? upstream.origin, LEAN_CONTEXT_STORE_DIR: store, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  let err = "";
  let exited = null;
  const waiters = new Set();
  const poke = () => { for (const f of [...waiters]) f(); };
  child.stdout.on("data", (d) => { out += d; poke(); });
  child.stderr.on("data", (d) => { err += d; });
  child.once("exit", (code, signal) => { exited = { code, signal }; poke(); });
  t.defer(async () => {
    if (exited) return;
    child.kill("SIGTERM");
    await new Promise((resolve) => { const timer = setTimeout(resolve, 2000); waiters.add(() => { if (exited) { clearTimeout(timer); resolve(); } }); });
    if (!exited) child.kill("SIGKILL");
  });
  const svc = { port, dir, store, upstream, out: () => out, err: () => err, exited: () => exited };
  svc.lines = () => out.split("\n").filter((l) => l.startsWith("lean "));
  svc.nextLines = (n) =>
    new Promise((resolve) => {
      const timer = setTimeout(() => { waiters.delete(check); resolve(svc.lines()); }, 5000);
      const check = () => { if (svc.lines().length >= n) { clearTimeout(timer); waiters.delete(check); resolve(svc.lines()); } };
      waiters.add(check);
      check();
    });
  for (let i = 0; i < READY_TRIES; i += 1) {
    if (exited) throw new Error(`lean-context exited ${JSON.stringify(exited)} before answering /health: ${(err + out).trim().split("\n")[0]}`);
    try {
      if ((await request(svc, "GET", "/health")).status === 200) return svc;
    } catch { /* not listening yet */ }
    await sleep(50);
  }
  throw new Error("lean-context did not answer /health within 10 s");
}

/** Start the binary with the given env and wait for it to end (it must refuse): { code, text }. */
export async function runOnce(env, ms = 5000) {
  const child = spawn(BINARY, [], { env: { PATH: process.env.PATH, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let text = "";
  child.stdout.on("data", (d) => { text += d; });
  child.stderr.on("data", (d) => { text += d; });
  return new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolve({ code: "still running after " + ms + " ms", text }); }, ms);
    child.once("exit", (code) => { clearTimeout(timer); resolve({ code, text }); });
  });
}

export function request(svc, method, target, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const bytes = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
    const h = { ...headers };
    if (bytes) h["content-length"] = bytes.length;
    const req = http.request({ host: "127.0.0.1", port: svc.port, method, path: target, headers: h }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.setTimeout(15000, () => req.destroy(new Error(`no answer to ${method} ${target} in 15 s`)));
    req.once("error", reject);
    req.end(bytes);
  });
}

/** The reply's JSON, or null. */
export const jsonOf = (res) => { try { return JSON.parse(res.body.toString("utf8")); } catch { return null; } };

/** One log line as an ordered key=value list. */
export const fields = (line) => Object.fromEntries(line.replace(/^lean /, "").split(" ").map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]));

// ---- bodies, written by hand as raw JSON text (odd spacing and \u escapes kept on purpose) ----
export const text = (s) => `{"type":"text","text":${J(s)}}`;
export const thinking = (sig) => `{"type":"thinking","thinking":"hm","signature":"${sig}"}`;
export const toolUse = (id, name, input) => `{"type":"tool_use","id":"${id}","name":"${name}","input":${input}}`;
export const toolResult = (id, content, extra = "") => `{"type":"tool_result","tool_use_id":"${id}","content":${content}${extra}}`;
export const asst = (...blocks) => `{"role":"assistant","content":[${blocks.join(",")}]}`;
export const userBlocks = (...blocks) => `{"role":"user","content":[${blocks.join(",")}]}`;
export const userText = (s) => `{"role":"user","content":${J(s)}}`;
export const body = (messages) => `{"model":"claude-opus-4-1","max_tokens":64000,"stream" : false,"system":[{"type":"text","text":"sys","cache_control":{"type":"ephemeral"}}],"messages":[${messages.join(",")}],"tools":[]}`;
export const long = (marker, n) => marker.repeat(Math.ceil(n / marker.length)).slice(0, n);

/** Turn 1 (heavy Read, long Write input, fetch result with its header), turn 2 opening with a task notification. */
export function conv() {
  const readText = ["alpha starts here " + "x".repeat(60), "second line " + "y".repeat(60), "READ-DEEP-".repeat(12)].join("\n");
  const writeInput = { file_path: "/proj/b.txt", content: "begin-write-content\n" + "ZZ-DEEP-".repeat(60) };
  const fetchText = 'key k9 · tool result · tool Read\ncall input: {"file_path":"/proj/c.txt"}\nresult (lines 1-40 of 400):\n' + "fetched body line\n".repeat(5);
  const report = "Survey report first line\n" + "REPORT-DEEP-".repeat(30) + "\nlast report line";
  const notice = `<system-reminder>\n[SYSTEM NOTIFICATION - NOT USER INPUT]\n<task-notification>\n<task-id>t1</task-id>\n<status>completed</status>\n<summary>Agent finished the survey</summary>\n<result>${report}</result>\n</task-notification>\n</system-reminder>`;
  const odd = '{ "type" : "text", "text" : "caf\\u00e9 stays as sent" }';
  const readInput = '{"file_path" : "/proj/a.txt"}';
  const turn1 = [
    userText("turn one question"),
    asst(thinking("SIGONE"), odd, toolUse("toolu_R1", "Read", readInput)),
    userBlocks(toolResult("toolu_R1", J(readText))),
    asst(toolUse("toolu_W1", "Write", J(writeInput))),
    userBlocks(toolResult("toolu_W1", J("File created"))),
    asst(toolUse("toolu_F1", "mcp__lean__fetch", '{"key":"k9"}')),
    userBlocks(toolResult("toolu_F1", J(fetchText))),
    asst(text("turn one done")),
  ];
  const noticeMsg = userBlocks(`{"type":"text","text":${J(notice)},"cache_control":{"type":"ephemeral"}}`);
  const A = body([...turn1, noticeMsg]);
  const B = body([...turn1, noticeMsg, asst(thinking("SIGLONE")), userText("next question")]);
  return { A, B, readText, writeInput, fetchText, report, notice, odd, readInput, turn1, noticeMsg };
}