// protects: rust/lean-context/src/mcp.rs, rust/lean-context/src/store.rs
// writes: none
//
// A lean-context release binary over a scratch store folder (lib/lean_context_rig.mjs), a finished turn recording
// twelve Bash calls whose results are one length and hold walrus 1 to 12 times, one holding walrus and quokkaneedle
// once, and a mcp__lean__fetch copy holding walrus twenty times and fetchonlyword, then a current turn → tools/call
// search at /c/<chat>/mcp (lib/lean_mcp.mjs) → walrus answers ten lines, the pens of 12 down to 3 walruses in that order
// (bm25, best first), each "k7 · Bash · <description> · <short result> · ...<snippet of at most 160 characters>...";
// "is to walrus" answers the same (words under 3 characters dropped); "walrus quokkaneedle" answers the night report
// alone (AND); limit 1 answers the best line and limit 25 all thirteen; a word holding a double quote answers hits or
// the no-match line, never an error; "an of" is an error result; zebracorn and fetchonlyword (only the lean tool's own
// copy holds it) answer "no match in this chat's store"; the service is still up at the end.

import { spawnSync } from "node:child_process";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { call, calls, leanBody, postMessages, results, says, startLean, startUpstream, userSays } from "../lib/lean_context_rig.mjs";
import { brief, describe, mcpOpen, NO_MATCH } from "../lib/lean_mcp.mjs";

const CHAT = "case-mcp-search";
const PENS = Array.from({ length: 12 }, (_, i) => i + 1);
const ROW = 40;
const SNIPPET_MAX = 160;
const block = (rows) => rows.map((row) => row.padEnd(ROW, ".")).join("\n");
// Twenty rows of one width: pen p's result holds walrus p times, so at one length bm25 ranks by that count alone.
const penText = (pen) => block(Array.from({ length: 20 }, (_, i) => "pen " + pen + " row " + (i + 1) + ": " + (i < pen ? "walrus" : "empty")));
const NIGHT = block(Array.from({ length: 20 }, (_, i) => (i === 0 ? "night row 1: walrus and quokkaneedle" : "night row " + (i + 1) + ": quiet")));
const COPY = block(Array.from({ length: 20 }, (_, i) => "copy " + (i + 1) + ": walrus fetchonlyword"));
const BODY = leanBody([
  userSays("count the walruses in every pen"),
  calls(
    ...PENS.map((pen) => ["toolu_W" + pen, "Bash", { command: "cat pen" + pen + ".log", description: "List animal pen number " + pen }]),
    ["toolu_W13", "mcp__lean__fetch", { key: "k1" }],
    ["toolu_W14", "Bash", { command: "cat night.log", description: "Read the zoo night report" }],
  ),
  results(...PENS.map((pen) => ["toolu_W" + pen, penText(pen)]), ["toolu_W13", COPY], ["toolu_W14", NIGHT]),
  says("Counted."),
  userSays("which pen has the most?"),
]);
const hitLines = (answer) => answer.text.split("\n").filter((line) => line.trim());
const keysOf = (answer) => hitLines(answer).map((line) => /^(k\d+) · /.exec(line)?.[1] ?? "not-a-hit");

runCase(async (t) => {
  if (spawnSync("sqlite3", ["-version"]).error) return cannotRun("sqlite3 is not on PATH");
  const up = await startUpstream();
  const lean = await startLean(t, "lean-mcp-search");
  try {
    if (lean.error) return broken(lean.error);
    const sent = await postMessages(lean, CHAT, BODY, up.origin);
    if (sent.status !== 200) return broken("the send answered " + sent.status + " " + JSON.stringify(sent.text.slice(0, 160)));
    const db = path.join(lean.storeDir, CHAT + ".sqlite");
    const read = spawnSync("sqlite3", ["-readonly", "-batch", "-noheader", "-separator", "|", db, "select tool_use_id, key, short_result from calls"], { encoding: "utf8" });
    const rows = (read.stdout || "").trim().split("\n").filter(Boolean).map((row) => row.split("|"));
    if (rows.length !== 14) return broken("the store recorded " + rows.length + " calls, not 14 " + (read.stderr || "").trim());
    const key = Object.fromEntries(rows.map(([id, k]) => [id, k]));
    const short = Object.fromEntries(rows.map(([id, , form]) => [id, form]));
    const session = await mcpOpen(lean.origin, CHAT);
    if (!session.init.message?.result) return broken("initialize at /c/" + CHAT + "/mcp answered " + describe(session.init));
    const search = (args) => session.tool("search", args);
    const wrong = [];
    const answered = (label, answer) => {
      if (!answer.rpcError && !answer.isError && answer.status === 200 && answer.result) return true;
      wrong.push(label + " answered " + (answer.isError ? brief(answer) : describe(answer)));
      return false;
    };
    const ranked = PENS.slice().reverse().map((pen) => key["toolu_W" + pen]); // the pen of 12 walruses first
    const top = await search({ query: "walrus" });
    if (answered("search walrus", top)) {
      const got = keysOf(top);
      if (got.join(",") !== ranked.slice(0, 10).join(",")) wrong.push("search walrus answered " + got.length + " lines [" + got.join(", ") + "], not ten best first by bm25 [" + ranked.slice(0, 10).join(", ") + "]");
      const prefix = key.toolu_W12 + " · Bash · List animal pen number 12 · " + short.toolu_W12 + " · ";
      const first = hitLines(top)[0] ?? "";
      if (!first.startsWith(prefix)) wrong.push("the best hit reads " + JSON.stringify(first.slice(0, 220)) + ", not " + JSON.stringify(prefix + "...<snippet>..."));
      const badTail = hitLines(top).map((line) => line.split(" · ").at(-1)).find((tail) => {
        const snippet = /^\.\.\.([\s\S]+)\.\.\.$/.exec(tail)?.[1];
        return !snippet || snippet.length > SNIPPET_MAX || !snippet.replace(/[^a-z0-9]/gi, "").toLowerCase().includes("walrus");
      });
      if (badTail !== undefined) wrong.push("a hit ends " + JSON.stringify(badTail.slice(0, 220)) + ", not ...<a snippet of at most 160 characters holding walrus>...");
    }
    const spaced = await search({ query: "is to walrus" });
    if (answered("search \"is to walrus\"", spaced) && keysOf(spaced).join(",") !== ranked.slice(0, 10).join(",")) {
      wrong.push("search \"is to walrus\" answered [" + keysOf(spaced).join(", ") + "], not the walrus answer (words under 3 characters are dropped)");
    }
    const both = await search({ query: "walrus quokkaneedle" });
    if (answered("search \"walrus quokkaneedle\"", both) && keysOf(both).join(",") !== key.toolu_W14) {
      wrong.push("search \"walrus quokkaneedle\" answered [" + keysOf(both).join(", ") + "], not " + key.toolu_W14 + " alone (the words are joined with AND)");
    }
    const one = await search({ query: "walrus", limit: 1 });
    if (answered("search walrus limit 1", one) && keysOf(one).join(",") !== ranked[0]) wrong.push("search walrus limit 1 answered [" + keysOf(one).join(", ") + "], not " + ranked[0] + " alone");
    const all = await search({ query: "walrus", limit: 25 });
    const everyKey = [...ranked, key.toolu_W14].sort().join(",");
    if (answered("search walrus limit 25", all) && keysOf(all).slice().sort().join(",") !== everyKey) {
      wrong.push("search walrus limit 25 answered [" + keysOf(all).join(", ") + "], not the thirteen indexed calls holding walrus");
    }
    for (const query of ["zebracorn", "fetchonlyword"]) {
      const none = await search({ query });
      if (none.isError || none.rpcError || none.text.trim() !== NO_MATCH) {
        wrong.push("search " + query + " answered " + brief(none) + ", not " + NO_MATCH + (query === "fetchonlyword" ? " (only the lean tool's own call holds it)" : ""));
      }
    }
    const shortWords = await search({ query: "an of" });
    if (!shortWords.isError) wrong.push("search \"an of\" answered " + brief(shortWords) + ", not an error result (no word of 3 or more characters)");
    for (const query of ['walrus"', '"walrus', 'walrus" OR "zebracorn']) {
      const answer = await search({ query });
      const hits = hitLines(answer);
      const fine = !answer.rpcError && !answer.isError && answer.result && (answer.text.trim() === NO_MATCH || (hits.length > 0 && keysOf(answer).every((k) => k !== "not-a-hit")));
      if (!fine) wrong.push("search " + JSON.stringify(query) + " answered " + brief(answer) + ", not hits or " + NO_MATCH + " (each word is quoted)");
    }
    const health = await call(lean.origin, "GET", "/health").catch((error) => ({ status: 0, text: error.message }));
    if (health.status !== 200) wrong.push("after the searches /health answered " + health.status + ": the service is down (" + (lean.stderr().trim().split("\n").pop() || "no stderr") + ")");
    if (wrong.length) return broken(wrong.join("; "));
    return held("walrus: ten lines best first by bm25 (" + ranked.slice(0, 3).join(", ") + " ...) in the design's form; short words dropped, AND, limit 1 and 25, " +
      "quotes harmless, a short-word query an error result, no match for zebracorn and for the lean copy's word");
  } finally {
    if (!lean.error) await lean.stop();
    await up.close();
  }
});