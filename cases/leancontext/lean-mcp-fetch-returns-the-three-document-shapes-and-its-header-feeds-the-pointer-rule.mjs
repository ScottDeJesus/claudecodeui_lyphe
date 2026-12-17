// fetch's three documents: lean-context-mode phase 2 (the MCP server). A chat whose two-turn body was POSTed to the rewrite holds k1 (Read), k2 (Write with a long input) and k3 (agent report) → fetch returns three header lines then the body in the designed shape for a tool result, a tool call (marker lines counted) and a report, from_line and max_lines pick body lines, an unknown key is the error result "no such key: kN", and a fetch answer put back in a later request as a fetch tool_result is swapped for the pointer with the range and total read from its line 3.
//
// protects: rust/lean-context/src/mcp.rs, rust/lean-context/src/fetch.rs, rust/lean-context/src/routes.rs, rust/lean-context/src/store.rs, rust/lean-context/src/swap.rs
// writes: none

import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";
import { BINARY, J, SECRET, asst, body, conv, fields, jsonOf, long, request, startService, text as tb, toolResult, toolUse, userBlocks, userText } from "../lib/lean_rig.mjs";

const rpc = async (svc, chat, method, params, id = 1) => {
  const sent = J({ jsonrpc: "2.0", ...(id === undefined ? {} : { id }), method, ...(params === undefined ? {} : { params }) });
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
runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken(NOT_BUILT);
  const svc = await startService(t, { label: "lean-mcp-fetch" });
  const c = conv();
  const wrong = [];
  for (const b of [c.A, c.B]) {
    const r = await post(svc, "doc", b);
    if (r.status !== 200) return broken(`seeding POST answered ${r.status}`);
  }
  const fetch = async (args) => {
    const x = await callTool(svc, "doc", "fetch", args);
    if (x.status !== 200 || !/^application\/json/.test(x.type)) wrong.push(`fetch ${J(args)}: ${x.status} ${x.type} ${x.raw}`);
    return { x, tx: textOf(x) };
  };
  const expect = (label, got, exp) => {
    const g = typeof got === "string" ? got.replace(/\n$/, "") : got;
    if (g !== exp) wrong.push(`${label}: got ${clip(got)} wanted ${clip(exp)}`);
  };
  const rl = c.readText.split("\n");
  const h1 = ["key k1 · tool result · tool Read", 'call input: {"file_path" : "/proj/a.txt"}'];
  expect("fetch k1", (await fetch({ key: "k1" })).tx, [...h1, "result (lines 1-3 of 3):", ...rl].join("\n"));
  expect("k1 from_line 2 max_lines 1", (await fetch({ key: "k1", from_line: 2, max_lines: 1 })).tx, [...h1, "result (lines 2-2 of 3):", rl[1]].join("\n"));
  expect("k1 from_line 2", (await fetch({ key: "k1", from_line: 2 })).tx, [...h1, "result (lines 2-3 of 3):", rl[1], rl[2]].join("\n"));
  expect("k1 max_lines 2", (await fetch({ key: "k1", max_lines: 2 })).tx, [...h1, "result (lines 1-2 of 3):", rl[0], rl[1]].join("\n"));
  const wi = c.writeInput;
  const h2 = ["key k2 · tool call · tool Write", `call input: ${J({ file_path: wi.file_path, content: "<the value below>" })}`];
  const b2 = ['--- value of "content" ---', ...wi.content.split("\n"), "--- result ---", "File created"];
  expect("fetch k2", (await fetch({ key: "k2" })).tx, [...h2, `call (lines 1-${b2.length} of ${b2.length}):`, ...b2].join("\n"));
  expect("k2 from_line 4 max_lines 2", (await fetch({ key: "k2", from_line: 4, max_lines: 2 })).tx, [...h2, `call (lines 4-5 of ${b2.length}):`, b2[3], b2[4]].join("\n"));
  const rp = c.report.split("\n");
  expect("fetch k3", (await fetch({ key: "k3" })).tx, ["key k3 · agent report", "task: Agent finished the survey", `report (lines 1-${rp.length} of ${rp.length}):`, ...rp].join("\n"));
  const un = await fetch({ key: "k99" });
  if (un.x.result?.isError !== true || un.tx !== "no such key: k99") wrong.push(`unknown key: ${clip(un.x.result ?? un.x.error)}`);
  const ptr = (k, a, b, n) => `[lean ${k}] fetched during that turn (lines ${a}–${b} of ${n}) · the original is still in this chat's store · fetch ${k} again if you need it`;
  for (const [id, args, want] of [
    ["toolu_FX1", { key: "k1", from_line: 2, max_lines: 1 }, ptr("k1", 2, 2, 3)],
    ["toolu_FX2", { key: "k2" }, ptr("k2", 1, 5, 5)],
  ]) {
    const fx = await fetch(args);
    const rb = body([userText("q"), asst(toolUse(id, "mcp__lean__fetch", J(args))), userBlocks(toolResult(id, J([{ type: "text", text: fx.tx }]))), asst(tb("ok")), userText("go on")]);
    const before = svc.upstream.seen.length;
    const pr = await post(svc, "doc", rb);
    let got;
    try { got = JSON.parse(svc.upstream.seen[before].body.toString("utf8")).messages[2].content[0].content; } catch (e) { got = `no forwarded body (${pr.status}): ${e.message}`; }
    if (got !== want) wrong.push(`fetch answer for ${J(args)} fed back is ${clip(got)}, wanted ${clip(want)}`);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("fetch returns the tool result, tool call and agent report documents whole and by range, an unknown key is an error result, and a fetch answer fed back is swapped for the pointer with the right range");
});
