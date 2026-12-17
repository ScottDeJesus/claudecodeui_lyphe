// the mcp log line and the deleted chat: lean-context-mode phase 2 (the MCP server). A service answers mcp requests for a chat with a store → each logs route=mcp with the full field list, zeros for the rewrite counters, "-" for usage and no body text or secret, and none reaches the upstream; after DELETE /c/{chat} the chat's mcp fetch answers "no such key" and search "no keys match", and no store file comes back.
//
// protects: rust/lean-context/src/mcp.rs, rust/lean-context/src/fetch.rs, rust/lean-context/src/routes.rs, rust/lean-context/src/store.rs, rust/lean-context/src/swap.rs
// writes: none

import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";
import { BINARY, J, SECRET, asst, body, conv, fields, jsonOf, long, request, startService, text as tb, toolResult, toolUse, userBlocks, userText } from "../lib/lean_rig.mjs";

const rpc = async (svc, chat, method, params, id = 1) => {
  const sent = J({ jsonrpc: "2.0", ...(id === null ? {} : { id }), method, ...(params === undefined ? {} : { params }) });
  const r = await request(svc, "POST", `/c/${chat}/mcp`, { body: sent, headers: { "content-type": "application/json", accept: "application/json, text/event-stream" } });
  return Object.assign(r, { sent });
};
const callTool = async (svc, chat, name, args) => {
  const r = await rpc(svc, chat, "tools/call", { name, arguments: args });
  const j = jsonOf(r);
  return { status: r.status, type: r.headers["content-type"] ?? "", result: j?.result, error: j?.error, raw: r.body.toString("utf8").slice(0, 200) };
};
const textOf = (c) => (c.result?.content?.[0]?.type === "text" ? c.result.content[0].text : null);
const post = (svc, chat, b) => request(svc, "POST", `/c/${chat}/v1/messages`, { body: b, headers: { "content-type": "application/json", "x-api-key": SECRET } });
const clip = (s) => (typeof s === "string" ? J(s) : J(s ?? null)).slice(0, 260);
const NOT_BUILT = "rust/target/release/lean-context is not built (npm run build:engine)";
const KEYS = ["chat", "route", "class", "status", "swapped", "compacted", "notices", "pointers", "think_dropped", "think_freed", "bytes_in", "bytes_out", "in", "cache_read", "cache_write", "out", "think", "ms"];

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken(NOT_BUILT);
  const svc = await startService(t, { label: "lean-mcp-log" });
  const c = conv();
  const wrong = [];
  const seed = await post(svc, "log", c.A);
  if (seed.status !== 200) return broken(`seeding POST answered ${seed.status}`);
  const sent = [];
  const i0 = await rpc(svc, "log", "initialize", { protocolVersion: "2025-03-26", capabilities: {} }, 1);
  const n0 = await rpc(svc, "log", "notifications/initialized", undefined, null);
  const f0 = await rpc(svc, "log", "tools/call", { name: "fetch", arguments: { key: "k1" } }, 2);
  const s0 = await rpc(svc, "log", "tools/call", { name: "search", arguments: { query: "READ-DEEP-" } }, 3);
  const g0 = await request(svc, "GET", "/c/log/mcp");
  const want = [[i0, "200"], [n0, "202"], [f0, "200"], [s0, "200"], [g0, "405"]];
  const lines = await svc.nextLines(6);
  if (lines.length < 6) return broken(`${lines.length} log lines for 6 requests`);
  want.forEach(([r, status], i) => {
    const x = fields(lines[i + 1]);
    if (Object.keys(x).join(",") !== KEYS.join(",")) wrong.push(`mcp line ${i + 1} fields: ${Object.keys(x).join(",")}`);
    const exp = { chat: "log", route: "mcp", class: "-", status, swapped: "0", compacted: "0", notices: "0", pointers: "0", think_dropped: "0", think_freed: "0", in: "-", cache_read: "-", cache_write: "-", out: "-", think: "-" };
    for (const [k, v] of Object.entries(exp)) if (x[k] !== v) wrong.push(`mcp line ${i + 1} ${k}=${x[k]}, wanted ${v}`);
    if (r.sent && x.bytes_in !== String(Buffer.byteLength(r.sent))) wrong.push(`mcp line ${i + 1} bytes_in=${x.bytes_in}, request was ${Buffer.byteLength(r.sent)}`);
    if (!/^\d+$/.test(x.bytes_out ?? "")) wrong.push(`mcp line ${i + 1} bytes_out=${x.bytes_out}`);
  });
  if (fields(lines[0]).route !== "messages") wrong.push("the rewrite's own line lost route=messages");
  for (const leak of [SECRET, "alpha starts here", "READ-DEEP", "begin-write-content", "/proj/a.txt", "k1\""]) if (svc.out().includes(leak)) wrong.push(`stdout holds ${leak}`);
  const before = fs.readdirSync(svc.store).filter((n) => n.startsWith("log."));
  if (!before.includes("log.db")) wrong.push(`seeding left no log.db (${before.join(",")})`);

  const del = jsonOf(await request(svc, "DELETE", "/c/log"));
  if (del?.deleted !== true) wrong.push(`DELETE answered ${clip(del)}`);
  const stale = await callTool(svc, "log", "fetch", { key: "k1" });
  if (stale.status !== 200 || stale.result?.isError !== true || textOf(stale) !== "no such key: k1") wrong.push(`fetch after delete: ${stale.status} ${stale.raw}`);
  const gone = await callTool(svc, "log", "search", { query: "READ-DEEP-" });
  if (gone.status !== 200 || gone.result?.isError || textOf(gone)?.replace(/\n$/, "") !== "no keys match") wrong.push(`search after delete: ${gone.status} ${gone.raw}`);
  const again = await rpc(svc, "log", "initialize", { protocolVersion: "2025-03-26", capabilities: {} }, 4);
  if (again.status !== 200) wrong.push(`initialize after delete answered ${again.status}`);
  const after = fs.readdirSync(svc.store).filter((n) => n.startsWith("log."));
  if (after.length) wrong.push(`files back after delete: ${after.join(",")}`);
  if (svc.upstream.seen.length !== 1) wrong.push(`${svc.upstream.seen.length} requests reached the upstream, only the rewrite's one belongs there`);
  if (wrong.length) return broken(wrong.join("; "));
  return held("mcp requests log route=mcp with every field and no text, never reach the upstream, and a deleted chat gets no store and no original back");
});
