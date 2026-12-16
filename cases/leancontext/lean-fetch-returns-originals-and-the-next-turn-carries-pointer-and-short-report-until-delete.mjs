// Fetch and the pointer, joined (lean-context-mode phase 8): a chat's Read and a task notification are kept by the built service; fetch over
// /mcp returns each original by key, a fetch answer put back as a fetch tool_result in the next request's finished turn is forwarded as the
// pointer naming the fetch's own key, the notice report goes out as its short form, a later request repeats both byte for byte, stats count
// the keys, and DELETE /c/<chat> leaves no file of the chat in the store dir and the chat's requests go on forwarded unchanged.
//
// protects: rust/lean-context/src/fetch.rs, rust/lean-context/src/mcp.rs, rust/lean-context/src/swap.rs, rust/lean-context/src/notice.rs, rust/lean-context/src/stores.rs, rust/lean-context/src/routes.rs
// writes: none

import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";
import { BINARY, J, asst, body, conv, jsonOf, request, startService, text, toolResult, toolUse, userBlocks, userText } from "../lib/lean_rig.mjs";

const rpc = async (svc, chat, name, args) => {
  const r = await request(svc, "POST", `/c/${chat}/mcp`, { body: J({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), headers: { "content-type": "application/json", accept: "application/json, text/event-stream" } });
  return jsonOf(r)?.result?.content?.[0]?.text ?? null;
};

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken("rust/target/release/lean-context is not built (npm run build:engine)");
  const svc = await startService(t, { label: "lean-loop" });
  const c = conv();
  const rl = c.readText.split("\n");
  const json = { "content-type": "application/json" };
  const post = (b) => request(svc, "POST", "/c/loop/v1/messages", { body: b, headers: json });
  const T1 = [c.turn1[0], c.turn1[1], c.turn1[2], c.turn1[7]];
  const rA = body([...T1, c.noticeMsg]);
  if ((await post(rA)).status !== 200) return broken("seeding request was not answered 200");
  const wrong = [];
  const k1 = await rpc(svc, "loop", "fetch", { key: "k1" });
  if (!k1 || k1.split("\n")[0] !== "key k1 · tool result · tool Read" || !/^result \(lines 1-3 of 3\):$/.test(k1.split("\n")[2] ?? "") || !k1.endsWith(c.readText)) wrong.push(`fetch k1 did not return the Read whole: ${J(k1).slice(0, 160)}`);
  const part = await rpc(svc, "loop", "fetch", { key: "k1", from_line: 2, max_lines: 1 });
  if (!part || !part.endsWith("\n" + rl[1]) || part.includes(rl[2])) wrong.push("fetch k1 from_line 2 max_lines 1 did not return line 2 alone");
  const T2 = [c.noticeMsg, asst(toolUse("toolu_FX", "mcp__lean__fetch", '{"key":"k1"}')), userBlocks(toolResult("toolu_FX", J(k1 ?? ""))), asst(text("noted"))];
  const rB = body([...T1, ...T2, userText("q-three")]);
  const nB = (await Promise.all([post(rB)]))[0];
  const rC = body([...T1, ...T2, userText("q-three"), asst(text("three done")), userText("q-four")]);
  await post(rC);
  const seen = svc.upstream.seen.filter((s) => s.url.endsWith("/v1/messages")).map((s) => s.body.toString("utf8"));
  if (nB.status !== 200 || seen.length !== 3) return broken(`upstream saw ${seen.length} messages bodies, wanted 3`);
  const [, fB, fC] = seen;
  const pointer = "[lean k1] fetched during that turn (lines 1–3 of 3) · the original is still in this chat's store · fetch k1 again if you need it";
  if (!fB.includes(J(pointer))) wrong.push("request B did not forward the fetch result as the pointer naming k1");
  if (fB.includes("fetched body line")) wrong.push("request B still carries the fetch text");
  if (!/\[lean k2\] agent report/.test(fB) || fB.includes("REPORT-DEEP-")) wrong.push("request B did not forward the notice report as its short form k2");
  if (!fB.endsWith(rB.slice(rB.indexOf(userText("q-three"))))) wrong.push("request B: the current turn is not as sent");
  const cut = (s) => s.slice(0, s.indexOf(userText("q-three")));
  if (!fC.startsWith(cut(fB))) wrong.push("request C did not repeat the pointer and the short report byte for byte");
  const k2 = await rpc(svc, "loop", "fetch", { key: "k2" });
  const kl = (k2 ?? "").split("\n");
  if (kl[0] !== "key k2 · agent report" || kl[1] !== "task: Agent finished the survey" || !/^report \(lines 1-3 of 3\):$/.test(kl[2] ?? "") || kl.slice(3).join("\n") !== c.report) wrong.push(`fetch k2 did not return the agent report whole: ${J(k2).slice(0, 160)}`);
  const stats = jsonOf(await request(svc, "GET", "/c/loop/stats"));
  if (stats?.keys !== 2 || !(stats?.freed_chars > 0) || stats?.freed_tokens !== Math.round(stats.freed_chars / 3)) wrong.push(`stats ${J(stats)}`);
  const del = jsonOf(await request(svc, "DELETE", "/c/loop"));
  const left = fs.readdirSync(svc.store).filter((x) => x.startsWith("loop.db"));
  if (del?.deleted !== true || left.length) wrong.push(`delete answered ${J(del)}, files left ${left.join(",")}`);
  await post(rC);
  const after = svc.upstream.seen.filter((s) => s.url.endsWith("/v1/messages")).at(-1)?.body.toString("utf8");
  if (after !== rC || fs.readdirSync(svc.store).some((x) => x.startsWith("loop.db"))) wrong.push("after delete the chat's body was not forwarded unchanged with no store opened");
  return wrong.length ? broken(wrong.join(" | ").slice(0, 380)) : held("fetch returns k1 and the k2 report whole; the next turn carries the pointer and short report, repeated; delete leaves no file");
});