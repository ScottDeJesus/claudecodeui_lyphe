// lean-context's store and its delete (lean-context-mode, phase 1): an address that is not loopback ends the start with one line, exit 2; a
// running service keeps each chat in <dir>/<chat>.db (+ -wal, -shm) at 0600 in a 0700 dir, with calls and notices rows holding the bytes
// as received and the FTS5 table filled, and /stats adds those rows up (zeros, and no file, for a chat with no store); DELETE /c/<chat>
// removes the three files, answers deleted true then false, and that chat is then forwarded unchanged and opens no store while another
// chat's store stays.
//
// protects: rust/lean-context/src/store.rs, rust/lean-context/src/config.rs, rust/lean-context/src/proxy.rs, rust/lean-context/src/main.rs
// writes: none

import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { broken, held, runCase } from "../lib/case.mjs";
import { BINARY, J, conv, freePort, jsonOf, request, runOnce, startService } from "../lib/lean_rig.mjs";

const mode = (p) => (fs.statSync(p).mode & 0o777).toString(8);

runCase(async (t) => {
  if (!fs.existsSync(BINARY)) return broken("rust/target/release/lean-context is not built (npm run build:engine)");
  const wrong = [];
  for (const host of ["0.0.0.0", "[::]", "192.168.1.5"]) {
    const r = await runOnce({ LEAN_CONTEXT_ADDR: `${host}:${await freePort()}` });
    if (r.code !== 2 || r.text.trim().split("\n").length !== 1) wrong.push(`${host}: exit ${r.code}, ${JSON.stringify(r.text.slice(0, 80))}`);
  }
  const svc = await startService(t, { label: "lean-store" });
  const c = conv();
  const json = { "content-type": "application/json" };
  await request(svc, "POST", "/c/other/v1/messages", { body: c.A, headers: json });
  await request(svc, "POST", "/c/store1/v1/messages", { body: c.A, headers: json });
  await request(svc, "POST", "/c/store1/v1/messages", { body: c.B, headers: json });
  const db = path.join(svc.store, "store1.db");
  if (mode(svc.store) !== "700") wrong.push("store dir mode " + mode(svc.store));
  for (const f of [db, db + "-wal", db + "-shm"]) {
    if (!fs.existsSync(f)) wrong.push("missing " + path.basename(f));
    else if (mode(f) !== "600") wrong.push(`${path.basename(f)} mode ${mode(f)}`);
  }
  let total = 0;
  if (fs.existsSync(db)) {
    const d = new DatabaseSync(db, { readOnly: true });
    t.defer(() => { try { d.close(); } catch { /* closed */ } });
    const calls = d.prepare("select key, tool_use_id, tool, input_json, result_json, is_error, short_input_json, short_result, freed_chars from calls order by length(key), key").all();
    const [k1, k2] = calls;
    if (calls.length !== 2 || k1?.key !== "k1" || k1.tool_use_id !== "toolu_R1" || k1.tool !== "Read") wrong.push("calls rows: " + JSON.stringify(calls.map((r) => [r.key, r.tool_use_id, r.tool])));
    else {
      if (k1.input_json !== c.readInput) wrong.push("k1 input_json is not the bytes received: " + k1.input_json);
      if (!String(k1.result_json).includes(J(c.readText).slice(0, 50))) wrong.push("k1 result_json lost the result");
      if (k1.short_input_json !== null || !String(k1.short_result).startsWith("[lean k1] ok")) wrong.push("k1 short forms: " + JSON.stringify([k1.short_input_json, k1.short_result]));
      if (k2.input_json !== J(c.writeInput)) wrong.push("k2 input_json is not the bytes received");
      if (!String(k2.short_input_json).includes('"file_path":"/proj/b.txt","content":"[lean k2 · 500 chars]') || k2.short_result !== null) wrong.push("k2 short forms: " + JSON.stringify([k2.short_input_json, k2.short_result]).slice(0, 160));
      if (!(k1.freed_chars > 0 && k2.freed_chars > 0)) wrong.push("freed_chars not above zero");
    }
    const n = d.prepare("select key, summary, report, short_report, freed_chars from notices").all();
    if (n.length !== 1 || n[0].key !== "k3" || n[0].summary !== "Agent finished the survey" || !String(n[0].report).includes("REPORT-DEEP-") || !String(n[0].short_report).startsWith("[lean k3] agent report")) wrong.push("notices rows: " + JSON.stringify(n).slice(0, 200));
    const tables = d.prepare("select name, sql from sqlite_master where type = 'table'").all();
    for (const need of ["meta", "calls", "notices", "thinking"]) if (!tables.some((r) => r.name === need)) wrong.push("no table " + need);
    const fts = tables.find((r) => /fts5/i.test(r.sql ?? "") && /trigram/i.test(r.sql ?? ""));
    if (!fts) wrong.push("no FTS5 table with the trigram tokenizer");
    else if (d.prepare(`select count(*) c from "${fts.name}_content"`).get().c !== 3) wrong.push("the FTS table does not hold 3 rows");
    if (!/^k?[34]$/.test(String(d.prepare("select v from meta where k = 'next_key'").get()?.v))) wrong.push("meta.next_key is " + JSON.stringify(d.prepare("select v from meta where k = 'next_key'").get()));
    total = d.prepare("select coalesce(sum(freed_chars),0) s from calls").get().s + d.prepare("select coalesce(sum(freed_chars),0) s from notices").get().s;
    d.close();
  }
  const st = jsonOf(await request(svc, "GET", "/c/store1/stats"));
  if (st?.keys !== 3 || st.freed_chars !== total || st.freed_tokens !== Math.round(total / 3)) wrong.push("stats " + JSON.stringify(st) + " vs freed sum " + total);
  const before = fs.readdirSync(svc.store).sort().join(",");
  const none = await request(svc, "GET", "/c/never/stats");
  if (none.body.toString() !== '{"keys":0,"freed_chars":0,"freed_tokens":0}' && JSON.stringify(jsonOf(none)) !== '{"keys":0,"freed_chars":0,"freed_tokens":0}') wrong.push("stats of a chat with no store: " + none.body.toString());
  if (fs.readdirSync(svc.store).sort().join(",") !== before) wrong.push("stats of an unknown chat created a file");
  const bad = await request(svc, "DELETE", "/c/bad.id");
  if (bad.status !== 400) wrong.push("DELETE of a bad chat id answered " + bad.status);
  const d1 = jsonOf(await request(svc, "DELETE", "/c/store1"));
  const left = fs.readdirSync(svc.store).filter((f) => f.startsWith("store1."));
  if (d1?.deleted !== true || left.length) wrong.push(`DELETE answered ${JSON.stringify(d1)}, files left ${left.join(",")}`);
  if (jsonOf(await request(svc, "DELETE", "/c/store1"))?.deleted !== false) wrong.push("the second DELETE did not answer deleted false");
  const n0 = svc.upstream.seen.length;
  await request(svc, "POST", "/c/store1/v1/messages", { body: c.B, headers: json });
  if (!svc.upstream.seen[n0]?.body.equals(Buffer.from(c.B))) wrong.push("after DELETE the chat's body was rewritten");
  if (fs.readdirSync(svc.store).some((f) => f.startsWith("store1."))) wrong.push("after DELETE the chat opened a store again");
  if (!fs.existsSync(path.join(svc.store, "other.db"))) wrong.push("another chat's store was removed");
  if (wrong.length) return broken(wrong.join("; "));
  return held("non-loopback exits 2 with one line; store dir 0700, three 0600 files, rows as received, FTS holds 3, stats add up, DELETE removes the files and the chat is forwarded unchanged");
});