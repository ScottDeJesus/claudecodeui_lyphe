// A growing lean chat, joined the way the operator's proof joins it (lean-context-mode phase 8): each request goes through a recording FRONT
// listener (what the CLI sent) to the built service, whose one upstream is a recording BEHIND listener (what was forwarded) that answers with a
// reply carrying a thinking block and its thinking tokens. The same body sent twice forwards identical bytes; every later request repeats the
// earlier short forms byte for byte; the current turn goes out exactly as sent; with X-Lean-Drop-Thinking the counted thinking block is dropped
// from a finished turn and the log line says think_dropped=1 think_freed=<its tokens>; every status is 200.
//
// protects: rust/lean-context/src/rewrite.rs, rust/lean-context/src/swap.rs, rust/lean-context/src/compact.rs, rust/lean-context/src/usage.rs, rust/lean-context/src/proxy.rs, rust/lean-context/src/logline.rs, rust/lean-context/src/store.rs
// writes: none

import fs from "node:fs";
import http from "node:http";

import { broken, held, runCase } from "../lib/case.mjs";
import { BINARY, J, asst, body, fields, long, request, startService, text, thinking, toolResult, toolUse, userBlocks, userText } from "../lib/lean_rig.mjs";

const SIG = "SIG-GROW-THINK";
const THINK_TOKENS = 90;

const listen = (t, handler) =>
  new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      t.defer(() => new Promise((done) => { server.closeAllConnections(); server.close(() => done()); }));
      resolve(server.address().port);
    });
  });
const collect = (req, then) => { const chunks = []; req.on("data", (c) => chunks.push(c)); req.on("end", () => then(Buffer.concat(chunks))); };

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken("rust/target/release/lean-context is not built (npm run build:engine)");
  const behind = [];
  const behindPort = await listen(t, (req, res) => collect(req, (b) => {
    behind.push(b);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(J({ type: "message", content: [{ type: "thinking", thinking: "hm", signature: SIG }, { type: "text", text: "ok" }], usage: { input_tokens: 5, cache_read_input_tokens: 6, cache_creation_input_tokens: 7, output_tokens: 120, output_tokens_details: { thinking_tokens: THINK_TOKENS } } }));
  }));
  const svc = await startService(t, { label: "lean-grow", upstreams: `http://127.0.0.1:${behindPort}` });
  const front = [];
  const frontPort = await listen(t, (req, res) => collect(req, (b) => {
    front.push(b);
    const up = http.request({ host: "127.0.0.1", port: svc.port, method: req.method, path: req.url, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.once("error", () => { res.writeHead(502); res.end(); });
    up.end(b);
  }));
  const send = (b, extra = {}) => request({ port: frontPort }, "POST", "/c/grow/v1/messages", { body: b, headers: { "content-type": "application/json", ...extra } });

  const readText = ["alpha starts here " + "x".repeat(60), "second line " + "y".repeat(60), "READ-DEEP-".repeat(12)].join("\n");
  const readText2 = ["file two starts " + "p".repeat(60), "FILE2-DEEP-".repeat(30)].join("\n");
  const writeInput = { file_path: "/proj/w.txt", content: "begin-write\n" + long("ZZ-DEEP-", 500) };
  const T1 = [userText("q-one"), asst(thinking(SIG), toolUse("toolu_R1", "Read", '{"file_path" : "/proj/a.txt"}')), userBlocks(toolResult("toolu_R1", J(readText))), asst(toolUse("toolu_W1", "Write", J(writeInput))), userBlocks(toolResult("toolu_W1", J("File created"))), asst(text("one done"))];
  const T2 = [userText("q-two"), asst(toolUse("toolu_R2", "Read", '{"file_path":"/proj/b.txt"}')), userBlocks(toolResult("toolu_R2", J(readText2))), asst(text("two done"))];
  const T3 = [userText("q-three"), asst(text("three done"))];
  const r1 = body([...T1, userText("q-two")]);
  const r2 = body([...T1, ...T2, userText("q-three")]);
  const r4 = body([...T1, ...T2, ...T3, userText("q-four")]);

  const base = svc.lines().length;
  const wrong = [];
  const statuses = [];
  for (const [b, extra] of [[r1, {}], [r1, {}], [r2, {}], [r2, { "x-lean-drop-thinking": "1" }], [r4, { "x-lean-drop-thinking": "1" }]]) statuses.push((await send(b, extra)).status);
  if (statuses.some((s) => s !== 200)) wrong.push(`statuses ${statuses.join(",")}`);
  if (front.length !== 5 || behind.length !== 5) return broken(`front saw ${front.length}, behind saw ${behind.length} bodies, wanted 5 each`);
  const sent = [r1, r1, r2, r2, r4];
  front.forEach((b, i) => { if (b.toString("utf8") !== sent[i]) wrong.push(`front body ${i + 1} is not what was sent`); });
  const f = behind.map((b) => b.toString("utf8"));
  if (!behind[0].equals(behind[1])) wrong.push("the same body sent twice forwarded different bytes");
  if (f[0] === r1 || !/\[lean k1\]/.test(f[0]) || !/\[lean k2 · /.test(f[0])) wrong.push("request 1 forwarded no short forms for the finished turn");
  if (!f[0].endsWith(r1.slice(r1.indexOf(userText("q-two"))))) wrong.push("request 1: the current turn is not byte for byte as sent");
  const prefix = f[0].slice(0, f[0].indexOf(userText("q-two")));
  if (!f[2].startsWith(prefix)) wrong.push("request 2 did not repeat turn 1's short forms byte for byte");
  if (!/\[lean k3\]/.test(f[2])) wrong.push("request 2 carried no short form for turn 2's Read");
  if (!f[2].endsWith(r2.slice(r2.indexOf(userText("q-three"))))) wrong.push("request 2: the current turn is not byte for byte as sent");
  const t12 = f[2].slice(0, f[2].indexOf(userText("q-three")));
  if (!f[3].includes(userText("q-three")) || f[3].includes(SIG)) wrong.push("request 3 (drop thinking) still holds the thinking block");
  if (!f[2].includes(SIG)) wrong.push("request 2 (no drop header) lost its thinking block");
  if (f[3].replace(/\{"type":"thinking","thinking":"hm","signature":"[^"]*"\},?/, "") !== f[3].replace(/\{"type":"thinking"[^}]*\},?/, "")) wrong.push("thinking removal is not whole-block");
  const t12b = f[4].slice(0, f[4].indexOf(userText("q-three")));
  if (!f[4].includes("[lean k3]") || !t12b.includes(t12.slice(t12.indexOf(userText("q-two"))))) wrong.push("request 4 did not repeat turn 2's short forms byte for byte");
  if (!f[4].endsWith(r4.slice(r4.indexOf(userText("q-four"))))) wrong.push("request 4: the current turn is not byte for byte as sent");

  const lines = (await svc.nextLines(base + 5)).filter((l) => /chat=grow /.test(l) && /route=messages/.test(l)).map(fields);
  if (lines.length !== 5) return broken(`${lines.length} messages log lines for the chat, wanted 5`);
  if (lines.some((x) => x.status !== "200" || x.fail !== undefined)) wrong.push("a log line has a non-200 status or a fail=");
  if (lines[0].compacted !== "2" || lines[1].compacted !== "0") wrong.push(`compacted ${lines[0].compacted} then ${lines[1].compacted}, wanted 2 then 0 (made once)`);
  if (lines[2].compacted !== "1") wrong.push(`request 2 compacted ${lines[2].compacted}, wanted 1`);
  if (lines[2].think_dropped !== "0" || lines[3].think_dropped !== "1" || lines[3].think_freed !== String(THINK_TOKENS)) wrong.push(`think_dropped/think_freed: ${lines.map((x) => x.think_dropped + "/" + x.think_freed).join(" ")} wanted 0/0 on 2, 1/${THINK_TOKENS} on 3`);
  if (lines[0].think !== String(THINK_TOKENS) || lines[0].out !== "120") wrong.push(`reply usage not read: out=${lines[0].out} think=${lines[0].think}`);
  const text_ = svc.out();
  for (const secret of ["alpha starts here", "ZZ-DEEP", "q-two"]) if (text_.includes(secret)) wrong.push(`the service logged body text (${secret})`);
  return wrong.length ? broken(wrong.join(" | ").slice(0, 380)) : held("5 requests through front and behind: repeats identical, current turns as sent, thinking dropped with 90 tokens freed, all 200");
});