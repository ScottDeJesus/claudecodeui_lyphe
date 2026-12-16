// lean-context makes a short form once and sends it byte for byte on every later request (lean-context-mode, phase 1): the built service, in
// front of a scratch echo upstream, is sent turn 1 finished (heavy Read, long Write input, a fetch result with its header, thinking) and the
// notice turn current; then turns 1 and 2 finished; each twice. The two forwarded bodies of a request are identical bytes, carry the
// designed texts, leave the head, the unreplaced messages and the current turn as received, and the log line per request has the designed
// fields and holds no secret or body text.
//
// protects: rust/lean-context/src/rewrite.rs, rust/lean-context/src/scan.rs, rust/lean-context/src/short.rs, rust/lean-context/src/notice.rs, rust/lean-context/src/heavy.rs, rust/lean-context/src/logline.rs, rust/lean-context/src/store.rs, rust/lean-context/src/proxy.rs
// writes: none

import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";
import { BINARY, SECRET, conv, fields, jsonOf, request, startService } from "../lib/lean_rig.mjs";

const KEYS = ["chat", "route", "class", "status", "swapped", "compacted", "notices", "pointers", "think_dropped", "think_freed", "bytes_in", "bytes_out", "in", "cache_read", "cache_write", "out", "think", "ms"];

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken("rust/target/release/lean-context is not built (npm run build:engine)");
  const svc = await startService(t, { label: "lean-repeat" });
  const c = conv();
  const base = { "content-type": "application/json", "accept-encoding": "gzip", "x-api-key": SECRET, "x-claude-code-request-class": "repl_main_thread" };
  const send = async (sent, drop = true) => {
    const before = svc.upstream.seen.length;
    const res = await request(svc, "POST", "/c/conv/v1/messages", { body: sent, headers: { ...base, ...(drop ? { "x-lean-drop-thinking": "1" } : {}), "x-lean-upstream": svc.upstream.origin + "/" } });
    return { res, up: svc.upstream.seen[before], text: svc.upstream.seen[before]?.body.toString("utf8") ?? "" };
  };
  const a1 = await send(c.A);
  const a2 = await send(c.A);
  const a3 = await send(c.A, false);
  const b1 = await send(c.B);
  const b2 = await send(c.B);
  const wrong = [];
  for (const [n, r] of Object.entries({ a1, a2, a3, b1, b2 })) if (!r.up) wrong.push(`${n}: nothing reached the upstream (status ${r.res.status})`);
  if (wrong.length) return broken(wrong.join("; "));
  if (!a1.up.body.equals(a2.up.body)) wrong.push("A forwarded twice is not byte-identical");
  if (!b1.up.body.equals(b2.up.body)) wrong.push("B forwarded twice is not byte-identical");
  if (a1.text === c.A) wrong.push("A went out as received: nothing was swapped");
  const pa = (() => { try { return JSON.parse(a1.text); } catch { return null; } })();
  const pb = (() => { try { return JSON.parse(b1.text); } catch { return null; } })();
  if (!pa || !pb) return broken([...wrong, "a forwarded body is not JSON"].join("; "));
  const readRe = /^\[lean k1\] ok · 3 lines · (\d+) chars · the complete Read result for file_path=\/proj\/a\.txt, seen in full when it ran and now kept in this chat's store \(fetch k1\) · starts: "alpha starts here x{52}"$/;
  const readShort = pa.messages[2]?.content?.[0]?.content;
  const m = readRe.exec(readShort ?? "");
  if (!m) wrong.push("Read result short form is " + JSON.stringify(readShort));
  else if (![c.readText.length, c.readText.length - 2].includes(Number(m[1]))) wrong.push(`Read result says ${m[1]} chars, the text has ${c.readText.length}`);
  const writeShort = pa.messages[3]?.content?.[0]?.input;
  const wantW = '[lean k2 · 500 chars] the complete "content" value of the Write call, sent in full as written and now kept in this chat\'s store (fetch k2) · begins: "begin-write-content"';
  if (writeShort?.content !== wantW || writeShort?.file_path !== "/proj/b.txt") wrong.push("Write input short form is " + JSON.stringify(writeShort));
  const pointer = "[lean k9] fetched during that turn (lines 1–40 of 400) · the original is still in this chat's store · fetch k9 again if you need it";
  if (pa.messages[6]?.content?.[0]?.content !== pointer) wrong.push("fetch result is " + JSON.stringify(pa.messages[6]?.content?.[0]?.content));
  for (const gone of ["READ-DEEP-", "ZZ-DEEP-"]) if (a1.text.includes(gone)) wrong.push(`${gone} still in the forwarded A`);
  for (const kept of [c.odd, c.readInput, '{"type":"tool_result","tool_use_id":"toolu_W1","content":"File created"}']) if (!a1.text.includes(kept)) wrong.push("lost as-sent bytes: " + kept.slice(0, 40));
  const head = c.A.slice(0, c.A.indexOf('"messages"'));
  if (!a1.text.startsWith(head + '"messages":[' + c.turn1[0] + ",")) wrong.push("the head or message 0 changed");
  const cur = c.A.lastIndexOf('{"role":"user"');
  if (!a1.text.endsWith(c.A.slice(cur))) wrong.push("A: the current turn is not byte for byte as sent");
  const curB = c.B.lastIndexOf('{"role":"user"');
  if (!b1.text.endsWith(c.B.slice(curB))) wrong.push("B: the current turn is not byte for byte as sent");
  if (pa.messages[1].content.some((b) => b.type === "thinking")) wrong.push("A: thinking not dropped with X-Lean-Drop-Thinking: 1");
  if (!a3.text.includes("SIGONE")) wrong.push("A without the header lost its thinking block");
  if (pb.messages[9]?.content?.[0]?.type !== "thinking") wrong.push("B: a message holding only thinking was emptied");
  const nb = pb.messages[8]?.content?.[0];
  if (!nb || !/^<system-reminder>\n\[SYSTEM NOTIFICATION - NOT USER INPUT\]\n<task-notification>\n<task-id>t1<\/task-id>\n<status>completed<\/status>\n<summary>Agent finished the survey<\/summary>\n<result>\[lean k3\] agent report · \d+ lines · [\d,]+ chars · read in full when it arrived and now kept in this chat's store \(fetch k3\) · starts: "Survey report first line"<\/result>\n<\/task-notification>\n<\/system-reminder>$/.test(nb.text) || nb.cache_control?.type !== "ephemeral")
    wrong.push("notice short form is " + JSON.stringify(nb).slice(0, 300));
  if (b1.text.includes("REPORT-DEEP-")) wrong.push("B: the report text is still in the body");
  for (const [i, path] of [[2, "content"], [6, "content"]]) if (pa.messages[i].content[0][path] !== pb.messages[i].content[0][path]) wrong.push(`message ${i} short form differs between A and B`);
  if (JSON.stringify(pa.messages[3].content[0].input) !== JSON.stringify(pb.messages[3].content[0].input)) wrong.push("the Write short form differs between A and B");
  for (const [n, r] of [["a1", a1], ["b1", b1]]) {
    const h = r.up.headers;
    if (Object.keys(h).some((k) => k.startsWith("x-lean-"))) wrong.push(`${n}: an x-lean-* header reached the upstream`);
    if (h["accept-encoding"] !== "identity") wrong.push(`${n}: accept-encoding is ${h["accept-encoding"]}`);
    if (h["x-api-key"] !== SECRET || !h["x-claude-code-request-class"]) wrong.push(`${n}: a request header was not forwarded`);
    if (h.host === `127.0.0.1:${svc.port}`) wrong.push(`${n}: host was forwarded`);
    if (h["content-length"] !== String(r.up.body.length) || r.up.url !== "/v1/messages") wrong.push(`${n}: length ${h["content-length"]} vs ${r.up.body.length}, url ${r.up.url}`);
    if (jsonOf(r.res)?.usage?.output_tokens !== 44) wrong.push(`${n}: the reply was not passed back`);
  }
  const lines = await svc.nextLines(5);
  if (lines.length !== 5) wrong.push(`${lines.length} log lines for 5 requests`);
  else {
    const f = lines.map(fields);
    const sents = [c.A, c.A, c.A, c.B, c.B];
    const ups = [a1, a2, a3, b1, b2];
    f.forEach((x, i) => {
      if (Object.keys(x).join(",") !== KEYS.join(",")) wrong.push(`line ${i + 1} fields: ${Object.keys(x).join(",")}`);
      const want = { chat: "conv", route: "messages", class: "repl_main_thread", status: "200", in: "11", cache_read: "22", cache_write: "33", out: "44", think: "-", bytes_in: String(Buffer.byteLength(sents[i])), bytes_out: String(ups[i].up.body.length) };
      for (const [k, v] of Object.entries(want)) if (x[k] !== v) wrong.push(`line ${i + 1} ${k}=${x[k]}, wanted ${v}`);
    });
    if (f[0].compacted !== "2" || f[0].swapped !== "2" || f[0].pointers !== "1" || f[0].think_dropped !== "1") wrong.push("line 1: " + lines[0].slice(0, 160));
    if (f[1].compacted !== "0" || f[1].swapped !== "2") wrong.push("line 2: " + lines[1].slice(0, 160));
    if (f[3].compacted !== "1" || f[3].notices !== "1") wrong.push("line 4: " + lines[3].slice(0, 160));
    if (f[4].compacted !== "0" || f[4].notices !== "1") wrong.push("line 5: " + lines[4].slice(0, 160));
  }
  for (const leak of [SECRET, "READ-DEEP-", "ZZ-DEEP-", "REPORT-DEEP-", "caf", "begin-write-content"]) if (svc.out().includes(leak)) wrong.push(`stdout holds ${leak}`);
  if (wrong.length) return broken(wrong.join("; "));
  return held("A and B each forwarded byte-identically twice with the designed short forms, current turn/head/unreplaced bytes as received, five log lines with every field and no secret");
});