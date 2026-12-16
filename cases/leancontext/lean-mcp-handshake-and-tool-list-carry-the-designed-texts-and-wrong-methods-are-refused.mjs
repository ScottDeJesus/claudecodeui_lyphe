// the MCP handshake and tool list, rust/lean-context/src/mcp.rs: lean-context-mode phase 2 (the MCP server). A service with Lean's rewrite built is POSTed JSON-RPC to /c/{chat}/mcp with no session: initialize echoes the asked protocolVersion and answers capabilities {tools:{}}, serverInfo lean with the crate version and the exact instructions; ping gives {}, notifications give 202 with no body, an unknown method with an id gives -32601, tools/list gives fetch and search with their exact descriptions and schemas; every reply is application/json; GET, PUT and DELETE on the path give 405 and a bad chat id gives 400.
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
const DESC_FETCH = "Return the original call and result kept in this chat's store for a key such as k7. from_line and max_lines read part of it.";
const DESC_SEARCH = "Find keys by words: one line per key whose text contains the query.";
const INSTRUCTIONS = "Earlier turns of this chat are kept lean. While a turn runs, every tool result and input in it is whole, a fetch result included, exactly as the tool returned it, and your answers in that turn were written from the whole content. Only after a turn ends are its long tool results and long input values moved to this chat's store, with short forms left in their place, so a short form in an earlier turn is not what you saw then and your earlier answers stand. [lean k7] ... stands for a tool result kept in this chat's store, and [lean k7 · N chars] for a long input value kept there. fetch with the key (k7) returns the original call and its result, and from_line and max_lines read part of it; fetch only when you need the content again, not to re-check an earlier answer. search finds keys by words. A [lean k7] line inside a task notification stands for a background agent's report kept in the store the same way.";

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken(NOT_BUILT);
  const svc = await startService(t, { label: "lean-mcp-hs" });
  const wrong = [];
  const health = jsonOf(await request(svc, "GET", "/health"));
  const isJson = (r) => /^application\/json/.test(r.headers["content-type"] ?? "");
  for (const [ver, id] of [["2025-03-26", 1], ["2099-12-31", "abc"]]) {
    const r = await rpc(svc, "c1", "initialize", { protocolVersion: ver, capabilities: {}, clientInfo: { name: "probe", version: "1" } }, id);
    const j = jsonOf(r);
    const res = j?.result;
    if (r.status !== 200) { wrong.push(`initialize ${ver}: status ${r.status} ${clip(r.body.toString("utf8"))}`); continue; }
    if (!isJson(r)) wrong.push(`initialize ${ver}: content-type ${r.headers["content-type"]}`);
    if (r.headers["mcp-session-id"]) wrong.push("initialize sets a session id");
    if (j?.jsonrpc !== "2.0" || j?.id !== id) wrong.push(`initialize ${ver}: envelope ${clip(r.body.toString("utf8"))}`);
    if (res?.protocolVersion !== ver) wrong.push(`initialize asked ${ver}, answered ${clip(res?.protocolVersion)}`);
    if (J(res?.capabilities) !== '{"tools":{}}') wrong.push(`capabilities ${clip(res?.capabilities)}`);
    if (res?.serverInfo?.name !== "lean" || !res?.serverInfo?.version || res.serverInfo.version !== health?.version) wrong.push(`serverInfo ${clip(res?.serverInfo)} against health version ${health?.version}`);
    if (res?.instructions !== INSTRUCTIONS) wrong.push(`instructions differ: ${clip(res?.instructions)}`);
  }
  const tlr = await rpc(svc, "c2", "tools/list", undefined, 2);
  const tools = jsonOf(tlr)?.result?.tools ?? [];
  if (tlr.status !== 200 || !isJson(tlr)) wrong.push(`tools/list on a chat never initialized: ${tlr.status} ${tlr.headers["content-type"]}`);
  if (tools.map((x) => x.name).sort().join(",") !== "fetch,search") wrong.push(`tools/list names ${clip(tools.map((x) => x.name))}`);
  const fe = tools.find((x) => x.name === "fetch");
  const se = tools.find((x) => x.name === "search");
  if (fe?.description !== DESC_FETCH) wrong.push(`fetch description ${clip(fe?.description)}`);
  if (se?.description !== DESC_SEARCH) wrong.push(`search description ${clip(se?.description)}`);
  const fp = fe?.inputSchema;
  if (fp?.type !== "object" || J(fp?.required) !== '["key"]' || fp?.properties?.key?.type !== "string" || fp?.properties?.from_line?.type !== "integer" || fp?.properties?.max_lines?.type !== "integer") wrong.push(`fetch schema ${clip(fp)}`);
  const sp = se?.inputSchema;
  if (sp?.type !== "object" || J(sp?.required) !== '["query"]' || sp?.properties?.query?.type !== "string" || sp?.properties?.limit?.type !== "integer" || sp?.properties?.limit?.minimum !== 1 || sp?.properties?.limit?.maximum !== 25) wrong.push(`search schema ${clip(sp)}`);
  const pg = await rpc(svc, "c1", "ping", undefined, 3);
  if (pg.status !== 200 || !isJson(pg) || J(jsonOf(pg)?.result) !== "{}" || jsonOf(pg)?.id !== 3) wrong.push(`ping: ${pg.status} ${clip(pg.body.toString("utf8"))}`);
  for (const m of ["notifications/initialized", "notifications/cancelled"]) {
    const n = await rpc(svc, "c1", m, undefined, null);
    if (n.status !== 202 || n.body.length !== 0) wrong.push(`notification ${m}: ${n.status} with ${n.body.length} bytes`);
  }
  const un = await rpc(svc, "c1", "resources/list", undefined, 9);
  const uj = jsonOf(un);
  if (!isJson(un) || uj?.error?.code !== -32601 || uj?.id !== 9 || uj?.result !== undefined) wrong.push(`unknown method: ${un.status} ${clip(un.body.toString("utf8"))}`);
  for (const m of ["GET", "PUT", "DELETE"]) {
    const r = await request(svc, m, "/c/c1/mcp");
    if (r.status !== 405) wrong.push(`${m} /c/c1/mcp answered ${r.status}`);
  }
  const bad = await request(svc, "POST", "/c/bad%20id/mcp", { body: "{}", headers: { "content-type": "application/json" } });
  if (bad.status !== 400 || !bad.body.toString("utf8").includes("bad chat id")) wrong.push(`bad chat id on /mcp: ${bad.status} ${clip(bad.body.toString("utf8"))}`);
  if (wrong.length) return broken(wrong.join("; "));
  return held("initialize echoes the version and carries the exact instructions, tools/list has the two exact tools, ping, notifications, unknown method, 405 and bad chat id all answered as designed");
});
