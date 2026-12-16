// fetch's tail on a result whose one line is over the cap: lean-context-mode phase 2 (the MCP server). A chat holds a Bash result of one 90,000-character line (no newline) → fetch k1 is cut with a tail that says fetch k1 from_line N for the rest → following the tails (at most six fetches) returns every character of that line, so the last marker of the line (M089) is read.
//
// protects: rust/lean-context/src/fetch.rs, rust/lean-context/src/mcp.rs
// writes: none

import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";
import { BINARY, J, SECRET, asst, body, jsonOf, request, startService, text as tb, toolResult, toolUse, userBlocks, userText } from "../lib/lean_rig.mjs";

const rpc = (svc, chat, method, params, id) => request(svc, "POST", `/c/${chat}/mcp`, { body: J({ jsonrpc: "2.0", id, method, params }), headers: { "content-type": "application/json", accept: "application/json, text/event-stream" } });
const post = (svc, chat, b) => request(svc, "POST", `/c/${chat}/v1/messages`, { body: b, headers: { "content-type": "application/json", "x-api-key": SECRET } });
const tailRe = /\[cut at 40,000 characters · fetch k1 from_line (\d+) for the rest\]\s*$/;

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken("rust/target/release/lean-context is not built (npm run build:engine)");
  const svc = await startService(t, { label: "lean-mcp-longline" });
  const line = Array.from({ length: 90 }, (_, i) => "M" + String(i).padStart(3, "0") + "-" + "x".repeat(995)).join("");
  const b = body([userText("q"), asst(toolUse("toolu_L1", "Bash", '{"command":"cat one-line.json"}')), userBlocks(toolResult("toolu_L1", J(line))), asst(tb("ok")), userText("next")]);
  const rs = await post(svc, "long", b);
  if (rs.status !== 200) return broken(`seeding POST answered ${rs.status}`);
  const seen = new Set();
  let args = { key: "k1" };
  const trail = [];
  for (let round = 1; round <= 6; round += 1) {
    const r = await rpc(svc, "long", "tools/call", { name: "fetch", arguments: args }, round);
    const text = jsonOf(r)?.result?.content?.[0]?.text;
    if (typeof text !== "string") return broken(`fetch round ${round}: ${r.status} ${r.body.toString("utf8").slice(0, 160)}`);
    for (const m of text.matchAll(/M(\d{3})-/g)) seen.add(Number(m[1]));
    const tail = tailRe.exec(text);
    trail.push(`${text.split("\n")[2]} tail=${tail ? tail[1] : "none"}`);
    if (!tail) break;
    args = { key: "k1", from_line: Number(tail[1]) };
  }
  if (!seen.has(89)) return broken(`following the tails reached markers 0..${Math.max(...seen)} of 0..89 of the one line; rounds: ${trail.join(" | ")}`);
  return held("following the tails of a fetch cut inside an over-long line reaches every marker of it");
});
