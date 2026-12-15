// protects: rust/lean-context/src/store.rs, rust/lean-context/src/main.rs
// writes: none
//
// A lean-context release binary over a scratch store folder it makes itself (lib/lean_context_rig.mjs) → one finished
// turn with a long Bash result and a long mcp__lean__fetch result is sent, then a current turn → the folder is mode
// 700 and <chat>.sqlite (with any -wal and -shm) mode 600, in WAL; meta holds schema 1 and next_key; calls has the
// design's ten columns in order, NOT NULL where the design says and tool_use_id UNIQUE, with k1 (Bash) and k2
// (mcp__lean__fetch); calls_fts is fts5 with tokenize trigram over key, tool, description, input_text, result_text and
// holds k1 alone, found by a word of its result; DELETE /c/<chat> answers 204 and leaves no .sqlite, -wal or -shm,
// answers 204 again and for a chat that never had a store, answers 400 to ids outside the pattern with a decoy file
// kept, never removes a directory named like a store, and the chat's next request starts a fresh store at k1.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { call, calls, leanBody, postMessages, results, says, startLean, startUpstream, textLines, userSays } from "../lib/lean_context_rig.mjs";

const CHAT = "case-store-1";
const NEEDLE = "quokkaneedle";
const BASH_TEXT = textLines("S", 12, 30) + "\nthe " + NEEDLE + " sits on the last line";
const FETCH_TEXT = "k1 · Bash · Print the store log\ninput:\n  {}\nresult (ok, 13 lines; lines 1-13 shown):\n" + textLines("F", 10, 30) + "\nthe " + NEEDLE + " again";
const BODY = leanBody([
  userSays("print the store log"),
  calls(["toolu_S1", "Bash", { command: "cat store.log", description: "Print the store log" }], ["toolu_S2", "mcp__lean__fetch", { key: "k1" }]),
  results(["toolu_S1", BASH_TEXT], ["toolu_S2", FETCH_TEXT]),
  says("Printed."),
  userSays("again?"),
]);
// name, type, notnull (null: not judged), pk
const COLUMNS = [
  ["key", "TEXT", null, 1], ["tool_use_id", "TEXT", 1, 0], ["input_hash", "TEXT", 1, 0], ["tool", "TEXT", 1, 0],
  ["input_json", "TEXT", 1, 0], ["result_json", "TEXT", 1, 0], ["is_error", "INTEGER", 1, 0],
  ["short_input_json", "TEXT", 0, 0], ["short_result", "TEXT", 0, 0], ["created_at", "TEXT", 1, 0],
];
const BAD_IDS = ["decoy.x", "%2E%2E", "..%2Fdecoy", "decoy%00", "a".repeat(129)];
const mode = (file) => (fs.statSync(file).mode & 0o777).toString(8);

runCase(async (t) => {
  if (spawnSync("sqlite3", ["-version"]).error) return cannotRun("sqlite3 is not on PATH");
  const up = await startUpstream();
  const lean = await startLean(t, "lean-store");
  try {
    if (lean.error) return broken(lean.error);
    const dir = lean.storeDir;
    const db = path.join(dir, CHAT + ".sqlite");
    const sql = (query) => {
      const run = spawnSync("sqlite3", ["-readonly", "-batch", "-noheader", "-separator", "|", db, query], { encoding: "utf8" });
      return run.status === 0 ? run.stdout.trim() : "ERROR " + (run.stderr || "").trim();
    };
    const sent = await postMessages(lean, CHAT, BODY, up.origin);
    if (sent.status !== 200) return broken("the send answered " + sent.status + " " + JSON.stringify(sent.text.slice(0, 160)));
    const wrong = [];
    if (mode(dir) !== "700") wrong.push("the store folder is mode " + mode(dir) + ", not 700");
    if (!fs.existsSync(db)) return broken("no " + CHAT + ".sqlite in the store folder after a compaction: " + fs.readdirSync(dir).join(", "));
    for (const suffix of ["", "-wal", "-shm"]) {
      if (fs.existsSync(db + suffix) && mode(db + suffix) !== "600") wrong.push(CHAT + ".sqlite" + suffix + " is mode " + mode(db + suffix) + ", not 600");
    }
    const journal = sql("PRAGMA journal_mode");
    if (journal !== "wal") wrong.push("journal_mode is " + journal + ", not wal");
    const meta = Object.fromEntries(sql("select k, v from meta").split("\n").map((row) => row.split("|")));
    if (meta.schema !== "1" || !/^k?3$/.test(meta.next_key ?? "")) wrong.push("meta holds " + JSON.stringify(meta) + ", not schema 1 and next_key 3 after k1 and k2");
    const columns = sql("select name, type, \"notnull\", pk from pragma_table_info('calls') order by cid").split("\n").map((row) => row.split("|"));
    COLUMNS.forEach(([name, type, notnull, pk], i) => {
      const got = columns[i] ?? [];
      if (got[0] !== name || got[1]?.toUpperCase() !== type || (notnull !== null && Number(got[2]) !== notnull) || Number(got[3]) !== pk) {
        wrong.push("calls column " + (i + 1) + " is " + JSON.stringify(got) + ", not " + name + " " + type + (notnull ? " NOT NULL" : "") + (pk ? " PRIMARY KEY" : ""));
      }
    });
    if (columns.length !== COLUMNS.length) wrong.push("calls has " + columns.length + " columns, not " + COLUMNS.length);
    const unique = sql("select count(*) from pragma_index_list('calls') i join pragma_index_info(i.name) c where i.\"unique\" = 1 and c.name = 'tool_use_id'");
    if (unique !== "1") wrong.push("calls.tool_use_id carries no UNIQUE index (" + unique + ")");
    const ftsSql = sql("select sql from sqlite_master where name = 'calls_fts'");
    if (!/fts5/i.test(ftsSql) || !/trigram/i.test(ftsSql)) wrong.push("calls_fts is " + JSON.stringify(ftsSql.slice(0, 200)) + ", not fts5 with tokenize trigram");
    const ftsColumns = sql("select name from pragma_table_info('calls_fts')").split("\n").join(",");
    if (ftsColumns !== "key,tool,description,input_text,result_text") wrong.push("calls_fts columns are " + ftsColumns);
    const rows = sql("select key, tool, tool_use_id, is_error, short_input_json is null, short_result is not null from calls order by key");
    if (rows !== "k1|Bash|toolu_S1|0|1|1\nk2|mcp__lean__fetch|toolu_S2|0|1|1") wrong.push("calls holds " + JSON.stringify(rows) + ", not k1 Bash and k2 mcp__lean__fetch with a short result and no short input");
    const indexed = sql("select key from calls_fts order by key").split("\n").join(",");
    const found = sql("select key from calls_fts where calls_fts match '\"" + NEEDLE + "\"'").split("\n").join(",");
    if (indexed !== "k1" || found !== "k1") wrong.push("calls_fts holds [" + indexed + "] and finds [" + found + "] for " + NEEDLE + ", not k1 alone (the lean tool's own call is never indexed)");

    const gone = await call(lean.origin, "DELETE", "/c/" + CHAT);
    const left = ["", "-wal", "-shm"].filter((suffix) => fs.existsSync(db + suffix));
    if (gone.status !== 204 || left.length) wrong.push("DELETE answered " + gone.status + " and left " + (left.map((suffix) => CHAT + ".sqlite" + suffix).join(", ") || "nothing"));
    for (const chat of [CHAT, "never-had-a-store"]) {
      const again = await call(lean.origin, "DELETE", "/c/" + chat);
      if (again.status !== 204) wrong.push("DELETE of " + chat + " with no store answered " + again.status + ", not 204");
    }
    const decoy = path.join(dir, "decoy.sqlite");
    const folder = path.join(dir, "dirchat.sqlite");
    fs.writeFileSync(decoy, "decoy");
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, "inside"), "kept");
    for (const id of BAD_IDS) {
      const refused = await call(lean.origin, "DELETE", "/c/" + id);
      if (refused.status !== 400) wrong.push("DELETE /c/" + id.slice(0, 24) + " answered " + refused.status + ", not 400");
    }
    await call(lean.origin, "DELETE", "/c/dirchat");
    if (!fs.existsSync(decoy)) wrong.push("a refused DELETE removed decoy.sqlite");
    if (!fs.existsSync(path.join(folder, "inside"))) wrong.push("DELETE /c/dirchat removed the directory dirchat.sqlite or its file");

    const fresh = await postMessages(lean, CHAT, BODY, up.origin);
    const went = up.seen.at(-1);
    const content = JSON.parse(went.body.toString("utf8")).messages[2].content.find((block) => block.tool_use_id === "toolu_S1")?.content;
    if (fresh.status !== 200 || !/^\[lean k1\] /.test(String(content)) || !fs.existsSync(db) || mode(db) !== "600") {
      wrong.push("after the delete the chat's next request answered " + fresh.status + ", sent toolu_S1 up as " + JSON.stringify(content).slice(0, 80) + " and left " + (fs.existsSync(db) ? "a file of mode " + mode(db) : "no file") + ", not a fresh store at k1, mode 600");
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("folder 700, file 600 in WAL; meta " + JSON.stringify(meta) + "; calls " + JSON.stringify(rows) + "; calls_fts trigram holding k1 alone; DELETE 204 left no file, 204 again and for no store, 400 for " +
      BAD_IDS.length + " bad ids with the decoy and the directory kept; the next request began again at k1");
  } finally {
    if (!lean.error) await lean.stop();
    await up.close();
  }
});
