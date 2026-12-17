// lean-context compacts one turn and swaps all (lean-context-mode, phase 1): sent turns 1 to 3 with 3 current, only the heavy calls of turn 2
// (the most recent finished) make rows k1..k3, turn 1 and the current turn stay as sent, and the calls the rule skips stay whole (an
// mcp__lean__ call, a call with no result, a 240-char result, a 200-char input); sent turns 1 to 4, turn 3 is compacted (k4), turn 2 swaps to
// the same short forms, turn 1 is still never compacted; the first body sent again leaves its current turn whole although its call is stored.
//
// protects: rust/lean-context/src/rewrite.rs, rust/lean-context/src/heavy.rs, rust/lean-context/src/scan.rs, rust/lean-context/src/store.rs
// writes: none

import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";
import { BINARY, J, asst, body, jsonOf, long, request, startService, text, toolResult, toolUse, userBlocks, userText } from "../lib/lean_rig.mjs";

const call = (id, name, input, content, extra = "") => [asst(toolUse(id, name, input)), userBlocks(toolResult(id, content, extra))];
const T1 = [userText("question 1"), ...call("toolu_a1", "Read", J({ file_path: "/proj/t1.txt" }), J(long("T1-DEEP-", 300))), asst(text("answer 1"))];
const T2 = [
  userText("question 2"),
  ...call("toolu_b1", "Read", J({ file_path: "/proj/t2.txt" }), J("t2 first line\n" + long("T2-DEEP-", 300))),
  ...call("toolu_b2", "Bash", J({ command: "make" }), J(long("ERR-DEEP-", 300)), ',"is_error":true'),
  ...call("toolu_b3", "Grep", J({ pattern: "x" }), J(long("G240-", 240))),
  ...call("toolu_b4", "Edit", J({ file_path: "/proj/e.txt", new_string: long("E200-", 200) }), J("ok")),
  ...call("toolu_b5", "Write", J({ file_path: "/proj/w.txt", content: "w201 first\n" + long("W201-", 190) }), J("ok")),
  ...call("toolu_b6", "mcp__lean__search", J({ query: "q" }), J(long("SEARCH-DEEP-", 400))),
  asst(toolUse("toolu_b7", "Write", J({ file_path: "/proj/orphan.txt", content: long("ORPH-DEEP-", 400) }))),
  asst(text("answer 2")),
];
const T3 = [userText("question 3"), ...call("toolu_c1", "Read", J({ file_path: "/proj/t3.txt" }), J("t3 first line\n" + long("T3-DEEP-", 300)))];
const REQ1 = body([...T1, ...T2, ...T3]);
const REQ2 = body([...T1, ...T2, ...T3, asst(text("answer 3")), userText("question 4")]);

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken("rust/target/release/lean-context is not built (npm run build:engine)");
  const svc = await startService(t, { label: "lean-scope" });
  const wrong = [];
  const send = async (sent) => {
    const before = svc.upstream.seen.length;
    await request(svc, "POST", "/c/scope/v1/messages", { body: sent, headers: { "content-type": "application/json" } });
    const got = svc.upstream.seen[before]?.body.toString("utf8");
    return { text: got, parsed: (() => { try { return JSON.parse(got); } catch { return null; } })() };
  };
  const stats = async () => jsonOf(await request(svc, "GET", "/c/scope/stats"));
  const r1 = await send(REQ1);
  if (!r1.parsed) return broken("request 1 did not reach the upstream as JSON");
  const has = (r, w) => r.text.includes(w);
  for (const w of ["T1-DEEP-", "G240-", "E200-", "SEARCH-DEEP-", "ORPH-DEEP-", "T3-DEEP-"]) if (!has(r1, w)) wrong.push(`request 1 lost ${w}`);
  for (const w of ["T2-DEEP-", "ERR-DEEP-".repeat(12), "W201-"]) if (has(r1, w)) wrong.push(`request 1 still holds ${w}`);
  if (!r1.text.startsWith(REQ1.slice(0, REQ1.indexOf(T2[0])))) wrong.push("request 1: turn 1 or the head changed");
  if (!r1.text.endsWith(REQ1.slice(REQ1.lastIndexOf(T3[0])))) wrong.push("request 1: the current turn changed");
  const m1 = r1.parsed.messages;
  if (!/^\[lean k1\] ok · /.test(m1[6]?.content?.[0]?.content ?? "")) wrong.push("Read t2 result: " + JSON.stringify(m1[6]?.content?.[0]?.content).slice(0, 80));
  if (!/^\[lean k2\] error · /.test(m1[8]?.content?.[0]?.content ?? "") || m1[8]?.content?.[0]?.is_error !== true) wrong.push("Bash error result: " + JSON.stringify(m1[8]?.content?.[0]).slice(0, 120));
  if (!(m1[13]?.content?.[0]?.input?.content ?? "").startsWith('[lean k3 · 201 chars] ')) wrong.push("Write input: " + JSON.stringify(m1[13]?.content?.[0]?.input).slice(0, 100));
  let s = await stats();
  if (s?.keys !== 3) wrong.push("after request 1 stats keys = " + JSON.stringify(s));
  const r2 = await send(REQ2);
  if (!r2.parsed) return broken([...wrong, "request 2 did not reach the upstream as JSON"].join("; "));
  if (!has(r2, "T1-DEEP-")) wrong.push("request 2: turn 1 was compacted (only the latest finished turn may be)");
  if (has(r2, "T3-DEEP-")) wrong.push("request 2: turn 3 was not compacted");
  if (!/^\[lean k4\] ok · /.test(r2.parsed.messages[21]?.content?.[0]?.content ?? "")) wrong.push("Read t3 result: " + JSON.stringify(r2.parsed.messages[21]?.content?.[0]?.content).slice(0, 80));
  for (const i of [6, 8, 13]) if (JSON.stringify(r2.parsed.messages[i]) !== JSON.stringify(m1[i])) wrong.push(`message ${i}: the short form changed between request 1 and 2`);
  s = await stats();
  if (s?.keys !== 4 || !(s.freed_chars > 0) || s.freed_tokens !== Math.round(s.freed_chars / 3)) wrong.push("after request 2 stats = " + JSON.stringify(s));
  const r3 = await send(REQ1);
  if (!has(r3, "T3-DEEP-")) wrong.push("request 1 sent again: the current turn was swapped although its call is stored");
  if (has(r3, "T2-DEEP-") || !has(r3, "T1-DEEP-")) wrong.push("request 1 sent again: turn 2/turn 1 forms changed");
  if ((await stats())?.keys !== 4) wrong.push("request 1 sent again made rows: " + JSON.stringify(await stats()));
  if (wrong.length) return broken(wrong.join("; "));
  return held("rows k1-k3 from turn 2 only, k4 from turn 3 on the next request, turn 1 and every current turn whole, skipped calls whole, short forms identical across requests, stats 4 keys");
});