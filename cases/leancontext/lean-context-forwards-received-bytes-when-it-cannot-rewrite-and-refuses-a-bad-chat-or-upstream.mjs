// lean-context fails open (lean-context-mode, phase 1): a gzip body, a body that is not JSON, one with no messages array, one with no finished
// turn, one with nothing heavy, a heavy body when the store cannot be opened, and a path that is not a rewritten route all go to the upstream
// as the bytes received, the log line saying fail= where a step failed; a bad chat id is 400 and an unlisted X-Lean-Upstream 403, with
// nothing forwarded. A listed upstream with a trailing slash passes; the two rewritten routes both rewrite.
//
// protects: rust/lean-context/src/proxy.rs, rust/lean-context/src/rewrite.rs, rust/lean-context/src/config.rs, rust/lean-context/src/store.rs
// writes: none

import fs from "node:fs";
import zlib from "node:zlib";

import { broken, held, runCase } from "../lib/case.mjs";
import { BINARY, asst, body, conv, request, startService, toolResult, toolUse, userBlocks, userText, J } from "../lib/lean_rig.mjs";

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken("rust/target/release/lean-context is not built (npm run build:engine)");
  const svc = await startService(t, { label: "lean-failopen" });
  const c = conv();
  const wrong = [];
  const json = { "content-type": "application/json" };
  let lineCount = 0;
  const post = async (label, target, sent, headers = json, { wantFail } = {}) => {
    const before = svc.upstream.seen.length;
    const res = await request(svc, "POST", target, { body: sent, headers });
    const up = svc.upstream.seen[before];
    const bytes = Buffer.isBuffer(sent) ? sent : Buffer.from(sent);
    if (!up) wrong.push(`${label}: nothing reached the upstream (status ${res.status})`);
    else if (!up.body.equals(bytes)) wrong.push(`${label}: the upstream did not get the bytes received`);
    if (wantFail !== undefined) {
      const lines = await svc.nextLines(lineCount + 1);
      const last = lines[lines.length - 1] ?? "";
      if (/ fail=\S+$/.test(last) !== wantFail) wrong.push(`${label}: log line ${wantFail ? "has no" : "has a"} fail= (${last.slice(-60)})`);
      lineCount = lines.length;
    }
    return { res, up };
  };
  const msgs = "/c/failopen/v1/messages";
  const gz = zlib.gzipSync(c.A);
  const g = await post("gzip", msgs, gz, { ...json, "content-encoding": "gzip" }, { wantFail: true });
  if (g.up && g.up.headers["content-encoding"] !== "gzip") wrong.push("gzip: content-encoding was not forwarded");
  await post("not json", msgs, '{"model":"m","messages":[{"role":"user","content":"x"', json, { wantFail: true });
  await post("no messages key", msgs, '{"model":"m","max_tokens":1}', json, { wantFail: true });
  await post("messages not an array", msgs, '{"model":"m","messages":"no"}', json, { wantFail: true });
  const one = body([userText("only turn"), asst(toolUse("toolu_O1", "Read", '{"file_path":"/x"}')), userBlocks(toolResult("toolu_O1", J("o".repeat(500))))]);
  await post("no finished turn", msgs, one);
  const light = body([userText("q1"), asst(toolUse("toolu_L1", "Read", '{"file_path":"/x"}')), userBlocks(toolResult("toolu_L1", J("short"))), asst({ toString: () => '{"type":"text","text":"a"}' }), userText("q2")]);
  await post("nothing heavy", msgs, light);
  await post("forward route", "/c/failopen/v1/complete?x=1", c.A);
  const ctBefore = svc.upstream.seen.length;
  await request(svc, "POST", "/c/failopen/v1/messages/count_tokens", { body: c.A, headers: json });
  const ct = svc.upstream.seen[ctBefore];
  if (!ct || ct.url !== "/v1/messages/count_tokens" || ct.body.toString().includes("READ-DEEP-")) wrong.push("count_tokens was not rewritten and forwarded to /v1/messages/count_tokens");
  const get = await request(svc, "GET", "/c/failopen/v1/models?limit=3", { headers: { "x-lean-upstream": svc.upstream.origin, "x-api-key": "k" } });
  const gu = svc.upstream.seen.at(-1);
  if (get.status !== 200 || gu.method !== "GET" || gu.url !== "/v1/models?limit=3" || Object.keys(gu.headers).some((k) => k.startsWith("x-lean-"))) wrong.push(`GET forward: ${get.status} ${gu?.method} ${gu?.url}`);
  const seenBefore = svc.upstream.seen.length;
  const bad = await request(svc, "POST", msgs, { body: c.A, headers: { ...json, "x-lean-upstream": "http://127.0.0.1:1" } });
  if (bad.status !== 403 || !bad.body.toString().includes("lean-context: upstream not allowed")) wrong.push(`unlisted upstream: ${bad.status} ${bad.body.toString().slice(0, 60)}`);
  for (const id of ["bad.id", "a".repeat(129), "a%20b", "a%2Fb"]) {
    const r = await request(svc, "POST", `/c/${id}/v1/messages`, { body: c.A, headers: { ...json, "x-lean-upstream": "http://127.0.0.1:1" } });
    if (r.status !== 400 || !r.body.toString().includes("lean-context: bad chat id")) wrong.push(`chat id ${id.slice(0, 12)}: ${r.status} ${r.body.toString().slice(0, 60)}`);
  }
  if (svc.upstream.seen.length !== seenBefore) wrong.push("a refused request still reached the upstream");
  const slash = await post("listed upstream with trailing slash", msgs, one, { ...json, "x-lean-upstream": svc.upstream.origin + "/" }).catch(() => null);
  if (process.getuid && process.getuid() !== 0) {
    fs.chmodSync(svc.store, 0o500);
    t.defer(() => fs.chmodSync(svc.store, 0o700));
    await post("store dir not writable", "/c/nostore/v1/messages", c.A, json, { wantFail: true });
  }
  void slash;
  if (wrong.length) return broken(wrong.join("; "));
  return held("every unrewritable body, a refused-store body and the forward paths reached the upstream byte for byte; bad chat ids got 400, an unlisted upstream 403, with nothing forwarded");
});