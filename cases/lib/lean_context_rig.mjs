// lean_context_rig.mjs — the lean-context service (rust/lean-context) as a case runs it: its release binary as a child
// process on a free loopback port over a scratch store folder, and a recording loopback upstream the case names in
// X-Lean-Upstream. Nothing of the box's own service (:8099) or its store (~/.cloudcli/lean) is touched.
//
//   import { startLean, startUpstream, call, postMessages, leanBody, SSE } from "../lib/lean_context_rig.mjs";
//   const up = await startUpstream();          // up.origin, up.seen [{method, url, headers, body (Buffer), closed (Promise)}], up.close()
//   const lean = await startLean(t, "swap");   // {error} when the binary is missing, will not run or never answers /health
//   lean.origin, lean.storeDir, lean.logLines(), lean.stderr(), await lean.stop()
//   await postMessages(lean, chat, bodyText, up.origin)  -> {status, headers, text}
//
// The upstream answers POST …/messages with SSE (a canned Anthropic stream with fixed usage and timings), POST
// …/count_tokens with {"input_tokens":42}, a target holding "hold=1" with message_start and then nothing (its
// request's close is recorded), and any other request 418 with an x-up header and a "teapot <method> <target>" body.

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { scratchDir } from "./scratch.mjs";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const LEAN_BIN = process.env.LEAN_CONTEXT_BIN || path.join(REPO, "rust/target/release/lean-context");
const READY_MS = 15000;
const STOP_MS = 5000;

/** The crate's version as rust/lean-context/Cargo.toml states it; "" when there is no crate. */
export function leanVersion() {
  try {
    return /^version\s*=\s*"([^"]+)"/m.exec(fs.readFileSync(path.join(REPO, "rust/lean-context/Cargo.toml"), "utf8"))?.[1] ?? "";
  } catch {
    return "";
  }
}

const sse = (name, data) => "event: " + name + "\ndata: " + JSON.stringify(data) + "\n\n";
const MESSAGE_START = sse("message_start", {
  type: "message_start",
  message: { id: "msg_case", type: "message", role: "assistant", model: "qwen-colab", content: [], stop_reason: null,
    usage: { input_tokens: 1234, cache_read_input_tokens: 567, output_tokens: 1 } },
});
/** The canned reply: input_tokens 1234, cache_read 567 in message_start's usage, prompt_n 89 in message_delta's timings. */
export const SSE = [
  MESSAGE_START,
  sse("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }),
  sse("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } }),
  sse("content_block_stop", { type: "content_block_stop", index: 0 }),
  sse("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 },
    timings: { prompt_n: 89, prompt_ms: 12.5, predicted_n: 2, predicted_ms: 3.1 } }),
  sse("message_stop", { type: "message_stop" }),
].join("");

/** A recording upstream on 127.0.0.1; every request is kept with its body and a promise of its close. */
export async function startUpstream() {
  const seen = [];
  const server = http.createServer((request, response) => {
    const chunks = [];
    let markClosed;
    const entry = { method: request.method, url: request.url, headers: request.headers, body: Buffer.alloc(0),
      closed: new Promise((resolve) => { markClosed = resolve; }) };
    seen.push(entry);
    response.on("close", () => markClosed(Date.now()));
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      entry.body = Buffer.concat(chunks);
      const target = request.url;
      if (request.method === "POST" && target.includes("hold=1")) {
        response.writeHead(200, { "content-type": "text/event-stream" });
        response.write(MESSAGE_START);
        return;
      }
      if (request.method === "POST" && /\/v1\/messages\/count_tokens(\?|$)/.test(target)) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end('{"input_tokens":42}');
        return;
      }
      if (request.method === "POST" && /\/v1\/messages(\?|$)/.test(target)) {
        response.writeHead(200, { "content-type": "text/event-stream", "x-up": "sse" });
        response.end(SSE);
        return;
      }
      response.writeHead(418, { "content-type": "text/plain", "x-up": "yes" });
      response.end("teapot " + request.method + " " + target);
    });
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return {
    origin: "http://127.0.0.1:" + server.address().port,
    seen,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => { probe.once("error", reject); probe.listen(0, "127.0.0.1", resolve); });
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/** One HTTP exchange with headers exactly as given (no pooling): {status, headers, text}. */
export function call(origin, method, target, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const { hostname, port } = new URL(origin);
    // The target goes up as written: a URL string would have Node fold %2E%2E and dot segments away first.
    const request = http.request({ hostname, port, path: target, method, headers, agent: false }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, text: Buffer.concat(chunks).toString("utf8") }));
      response.on("error", reject);
    });
    request.on("error", reject);
    request.end(body);
  });
}

/** POST a messages body for a chat, the way the CLI does (?beta=true), naming the upstream. */
export const postMessages = (lean, chat, body, upstream, extra = {}) =>
  call(lean.origin, "POST", "/c/" + chat + "/v1/messages?beta=true", {
    headers: { "content-type": "application/json", "anthropic-version": "2023-06-01", "x-lean-upstream": upstream, ...extra },
    body,
  });

/** The service on a free port over <scratch>/lean (not made beforehand: the service makes it). */
export async function startLean(t, label) {
  if (!fs.existsSync(LEAN_BIN)) return { error: "the service " + LEAN_BIN + " is not built: npm run build:engine builds the workspace" };
  const dir = await scratchDir(t, label);
  const storeDir = path.join(dir, "lean");
  const port = await freePort();
  const child = spawn(LEAN_BIN, ["serve", "--listen", "127.0.0.1:" + port, "--store-dir", storeDir], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let err = "";
  let exit = null;
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => { out += chunk; });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { err += chunk; });
  const exited = new Promise((resolve) => child.on("close", (code, signal) => { exit = { code, signal }; resolve(exit); }));
  const spawnError = await new Promise((resolve) => { child.once("spawn", () => resolve(null)); child.once("error", resolve); });
  if (spawnError) return { error: "the service " + LEAN_BIN + " would not run (" + (spawnError.code || spawnError.message) + ")" };
  const origin = "http://127.0.0.1:" + port;
  const stop = async () => {
    if (exit) return;
    child.kill("SIGTERM");
    const killer = setTimeout(() => child.kill("SIGKILL"), STOP_MS);
    await exited;
    clearTimeout(killer);
  };
  const deadline = Date.now() + READY_MS;
  for (;;) {
    if (exit) return { error: "lean-context serve ended " + (exit.signal || "exit " + exit.code) + " before /health answered: " + (err.trim().split("\n").pop() || "no stderr") };
    const health = await call(origin, "GET", "/health").catch(() => null);
    if (health?.status === 200) break;
    if (Date.now() > deadline) { await stop(); return { error: "lean-context serve answered no 200 /health on " + origin + " within " + READY_MS + " ms" }; }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { origin, port, storeDir, stop, logLines: () => out.split("\n").filter((line) => line.startsWith("lean ")), stderr: () => err };
}

// Message builders, in the shapes the Claude CLI sends.
export const userSays = (text) => ({ role: "user", content: text });
export const userBlocks = (text) => ({ role: "user", content: [{ type: "text", text }] });
export const calls = (...uses) => ({ role: "assistant", content: uses.map(([id, name, input]) => ({ type: "tool_use", id, name, input })) });
export const results = (...rows) => ({ role: "user", content: rows.map(([id, content, isError]) => ({ type: "tool_result", tool_use_id: id, content, ...(isError ? { is_error: true } : {}) })) });
export const says = (text) => ({ role: "assistant", content: [{ type: "text", text }] });

/** n lines "<tag> line i: …", joined by \n, no trailing newline. */
export const textLines = (tag, n, width = 40) =>
  Array.from({ length: n }, (_, i) => (tag + " line " + (i + 1) + ": ").padEnd(width, "x")).join("\n");

/** A messages body as raw text whose untouched fields carry forms a JS round trip would lose: 0.70, a 20-digit seed, key order z before a. */
export function leanBody(messages) {
  const rest = JSON.stringify({
    system: [{ type: "text", text: "You are a case.", cache_control: { type: "ephemeral" } }],
    tools: [{ name: "Bash", description: "Run a command", input_schema: { type: "object", properties: { command: { type: "string" } } } }],
    messages,
    stream: true,
  });
  return '{"model":"qwen-colab","max_tokens":4096,"temperature":0.70,"seed":12345678901234567890,"metadata":{"z":1,"a":2},' + rest.slice(1);
}
