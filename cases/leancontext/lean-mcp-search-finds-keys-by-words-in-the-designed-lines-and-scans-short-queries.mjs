// search: lean-context-mode phase 2 (the MCP server). A chat holds results, a long input and an agent report → search finds keys by words in their result text, input text, summary and report text with one designed line per key (kN · Tool · arg=value · ok|error · L lines · C chars, or the agent report form), "no keys match" on none, a query under three characters answered by a substring scan, FTS syntax characters in a query never an error, and limit 1..25 (default 10) bounds the lines.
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
const LINE = /^k\d+ · Read · file_path=\/proj\/f\d+\.txt · (ok|error) · \d+ lines? · \d+ chars$/;

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken(NOT_BUILT);
  const svc = await startService(t, { label: "lean-mcp-search" });
  const c = conv();
  const wrong = [];
  for (const b of [c.A, c.B]) {
    const r = await post(svc, "s", b);
    if (r.status !== 200) return broken(`seeding POST answered ${r.status}`);
  }
  const search = async (query, limit) => {
    const x = await callTool(svc, "s", "search", limit === undefined ? { query } : { query, limit });
    if (x.status !== 200 || x.result?.isError) wrong.push(`search ${J(query)}: ${x.status} ${x.raw}`);
    return (textOf(x) ?? "").replace(/\n$/, "");
  };
  const one = async (label, query, exp) => {
    const got = await search(query);
    if (got !== exp) wrong.push(`${label} ${J(query)}: got ${clip(got)} wanted ${clip(exp)}`);
  };
  const k1 = `k1 · Read · file_path=/proj/a.txt · ok · 3 lines · ${c.readText.length} chars`;
  const k3 = `k3 · agent report · Agent finished the survey · 3 lines · ${c.report.length} chars`;
  await one("result text", "READ-DEEP-", k1);
  await one("summary", "finished the survey", k3);
  await one("report text", "REPORT-DEEP-", k3);
  await one("nothing", "no-such-words-anywhere", "no keys match");
  const wr = await search("ZZ-DEEP");
  if (!wr.startsWith("k2 · Write · file_path=/proj/b.txt · ok · ") || wr.includes("\n")) wrong.push(`input text ZZ-DEEP: ${clip(wr)}`);
  const two = (await search("line")).split("\n").map((l) => l.split(" · ")[0]).sort().join(",");
  if (two !== "k1,k3") wrong.push(`'line' finds ${two}, wanted k1,k3`);
  const zz = await search("ZZ");
  if (!zz.startsWith("k2 · Write · ") || zz.includes("\n")) wrong.push(`two-character scan ZZ: ${clip(zz)}`);
  await one("two-character scan", "yy", k1);
  await one("two-character miss", "qq", "no keys match");
  for (const q of ['x"y', "NEAR(a b)", "a*", "AND", "READ-DEEP-\"", "(((", "k1 OR k3"]) {
    const got = await search(q);
    if (got !== "no keys match" && !got.split("\n").every((l) => /^k\d+ · /.test(l))) wrong.push(`query ${J(q)} answered ${clip(got)}`);
  }

  const msgs = [userText("q")];
  for (let i = 0; i < 12; i += 1) {
    const id = `toolu_M${i}`;
    msgs.push(asst(toolUse(id, "Read", J({ file_path: `/proj/f${i}.txt` }))));
    msgs.push(userBlocks(toolResult(id, J(`ZEBRA-COMMON ${i} ` + (i === 0 ? "ERR-ONLY-WORD " : "") + long("pad", 300)), i === 0 ? ',"is_error":true' : "")));
  }
  msgs.push(asst(tb("done")), userText("next"));
  const rm = await post(svc, "many", body(msgs));
  if (rm.status !== 200) return broken(`many-keys seeding POST answered ${rm.status}`);
  const many = async (limit) => {
    const x = await callTool(svc, "many", "search", limit === undefined ? { query: "ZEBRA-COMMON" } : { query: "ZEBRA-COMMON", limit });
    return (textOf(x) ?? `(${x.status} ${x.raw})`).replace(/\n$/, "").split("\n");
  };
  for (const [limit, n] of [[undefined, 10], [3, 3], [25, 12], [1, 1]]) {
    const ls = await many(limit);
    if (ls.length !== n || !ls.every((l) => LINE.test(l)) || new Set(ls.map((l) => l.split(" · ")[0])).size !== n) wrong.push(`limit ${limit}: ${ls.length} lines, first ${clip(ls[0])}`);
  }
  const er = await callTool(svc, "many", "search", { query: "ERR-ONLY-WORD" });
  const eline = (textOf(er) ?? "").replace(/\n$/, "");
  if (!/^k\d+ · Read · file_path=\/proj\/f0\.txt · error · \d+ lines? · \d+ chars$/.test(eline)) wrong.push(`error hit: ${clip(eline)}`);
  if (wrong.length) return broken(wrong.join("; "));
  return held("search answers one designed line per key from result, input, summary and report text, scans short queries, survives FTS syntax characters, honours limit and marks errors");
});
