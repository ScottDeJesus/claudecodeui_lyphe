// fetch's cut and image rules: lean-context-mode phase 2 (the MCP server). A chat holds a 72,000-character result → fetch k1 answers cut on a line boundary under 40,000 characters, line 3's B names the last whole line and the tail names from_line B+1, so following the tails rebuilds the original exactly; a result holding an image comes back with its image block when from_line is absent, and with " · 1 images not shown (fetch k1 without from_line)" on line 3 when from_line is given.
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
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken(NOT_BUILT);
  const svc = await startService(t, { label: "lean-mcp-cut" });
  const wrong = [];
  const lines = Array.from({ length: 9000 }, (_, i) => "L" + String(i + 1).padStart(6, "0"));
  const whole = lines.join("\n");
  const b = body([userText("q"), asst(toolUse("toolu_B1", "Bash", '{"command":"seq 9000"}')), userBlocks(toolResult("toolu_B1", J(whole))), asst(tb("ok")), userText("next")]);
  const rs = await post(svc, "cut", b);
  if (rs.status !== 200) return broken(`seeding POST answered ${rs.status}`);
  const tailRe = /^\[cut at 40,000 characters · fetch k1 from_line (\d+) for the rest\]$/;
  const got = [];
  let from = 1;
  let round = 0;
  while (from <= 9000 && round < 6) {
    round += 1;
    const c = await callTool(svc, "cut", "fetch", round === 1 ? { key: "k1" } : { key: "k1", from_line: from });
    const tx = textOf(c)?.replace(/\n$/, "");
    if (tx == null) { wrong.push(`fetch round ${round}: ${c.status} ${c.raw}`); break; }
    const ls = tx.split("\n");
    const m = /^result \(lines ([\d,]+)-([\d,]+) of ([\d,]+)\):$/.exec(ls[2] ?? "");
    if (!m) { wrong.push(`round ${round}: line 3 is ${clip(ls[2])}`); break; }
    const [A, B, T] = [m[1], m[2], m[3]].map((n) => Number(n.replaceAll(",", "")));
    const tail = tailRe.exec(ls[ls.length - 1]);
    const bl = ls.slice(3, tail ? -1 : undefined);
    if (tail && bl[bl.length - 1] === "") bl.pop();
    const chars = bl.join("\n").length;
    if (A !== from || T !== 9000) wrong.push(`round ${round}: header says lines ${A}-${B} of ${T}, asked from ${from} of 9000`);
    if (bl.length !== B - A + 1 || bl[0] !== lines[A - 1] || bl[bl.length - 1] !== lines[B - 1]) wrong.push(`round ${round}: ${bl.length} body lines against header ${A}-${B}`);
    if (chars > 40000) wrong.push(`round ${round}: body of ${chars} characters is over 40,000`);
    if (round === 1 && !tail) wrong.push("round 1: a 71,999-character result came back with no cut tail");
    got.push(...bl);
    if (tail) {
      if (Number(tail[1]) !== B + 1) wrong.push(`round ${round}: tail names from_line ${tail[1]}, last whole line is ${B}`);
      if (chars < 39700) wrong.push(`round ${round}: cut at ${chars} characters, far short of the 40,000 line boundary`);
      from = B + 1;
    } else {
      if (B !== T) wrong.push(`round ${round}: no tail but B=${B} of T=${T}`);
      break;
    }
  }
  if (got.join("\n") !== whole) wrong.push(`the pieces rebuild ${got.length} lines, not the original 9000`);
  const part = textOf(await callTool(svc, "cut", "fetch", { key: "k1", from_line: 5, max_lines: 10 }))?.split("\n") ?? [];
  if (part[2] !== "result (lines 5-14 of 9,000):" || part.length !== 13 || part[12] !== lines[13]) wrong.push(`range 5..14: ${clip(part.slice(0, 4))} with ${part.length} lines`);

  const imgResult = `[{"type":"text","text":"shot taken\\nsecond line"},{"type":"image","source":{"type":"base64","media_type":"image/png","data":"${PNG}"}}]`;
  const ib = body([userText("q"), asst(toolUse("toolu_S1", "Screenshot", '{"page":"home"}')), userBlocks(toolResult("toolu_S1", imgResult)), asst(tb("ok")), userText("next")]);
  const ri = await post(svc, "img", ib);
  if (ri.status !== 200) return broken(`image seeding POST answered ${ri.status}`);
  const fw = await callTool(svc, "img", "fetch", { key: "k1" });
  const fc = fw.result?.content ?? [];
  const l3 = textOf(fw)?.split("\n") ?? [];
  if (l3[0] !== "key k1 · tool result · tool Screenshot" || l3[2] !== "result (lines 1-2 of 2):") wrong.push(`image fetch whole header: ${clip(l3.slice(0, 3))}`);
  const im = fc.find((x) => x.type === "image");
  if (!im || im.data !== PNG || im.mimeType !== "image/png") wrong.push(`image fetch whole carries ${clip(fc.map((x) => x.type))} / ${clip(im)}`);
  if (fc[0]?.type !== "text") wrong.push("the text block does not come first");
  const fr = await callTool(svc, "img", "fetch", { key: "k1", from_line: 1 });
  const rl3 = textOf(fr)?.split("\n")[2] ?? "";
  if ((fr.result?.content ?? []).some((x) => x.type === "image")) wrong.push("fetch with from_line returned an image block");
  if (!rl3.startsWith("result (lines 1-2 of 2):") || !rl3.endsWith(" · 1 images not shown (fetch k1 without from_line)")) wrong.push(`line 3 with from_line: ${clip(rl3)}`);
  if (wrong.length) return broken(wrong.join("; "));
  return held("a 72,000-character result is cut on line boundaries below 40,000 characters with exact tails that rebuild the original, and images ride only a fetch without from_line");
});
