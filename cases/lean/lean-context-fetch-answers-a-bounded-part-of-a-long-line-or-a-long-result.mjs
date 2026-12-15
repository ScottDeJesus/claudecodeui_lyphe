// protects: rust/lean-context/src/mcp/fetch.rs, rust/lean-context/src/mcp.rs
// writes: none
//
// A lean-context release binary over a scratch store folder (lib/lean_context_rig.mjs), a finished turn recording a
// Bash call whose result is one line of about 300,000 characters (a minified JSON answer) and one whose result is
// 50,000 lines → tools/call fetch at /c/<chat>/mcp (lib/lean_mcp.mjs) with max_lines 1 on the first and with no
// window on the second → each answer holds at most 50,000 characters, under the 25,000-token MCP output ceiling the
// CLI applies by default, and the first begins that line: from_line and max_lines read a part of any result, a long
// line included.

import { spawnSync } from "node:child_process";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { call, calls, leanBody, postMessages, results, says, startLean, startUpstream, textLines, userSays } from "../lib/lean_context_rig.mjs";
import { brief, describe, mcpOpen } from "../lib/lean_mcp.mjs";

const CHAT = "case-mcp-fetch-bound";
const ANSWER_MAX_CHARS = 50000;
const LONG_LINE = '{"items":[' + Array.from({ length: 12000 }, (_, i) => '{"id":' + i + ',"name":"walrus"}').join(",") + "]}";
const MANY_LINES = textLines("M", 50000, 40);
const LINE_INPUT = { command: "curl -s http://127.0.0.1:9/items", description: "Fetch the minified items answer" };
const MANY_INPUT = { command: "cat walrus-listing.txt", description: "Print the long walrus listing" };
const BODY = leanBody([
  userSays("read the items and the listing"),
  calls(["toolu_B1", "Bash", LINE_INPUT], ["toolu_B2", "Bash", MANY_INPUT]),
  results(["toolu_B1", LONG_LINE], ["toolu_B2", MANY_LINES]),
  says("Read."),
  userSays("what is item 7 called?"),
]);

runCase(async (t) => {
  if (spawnSync("sqlite3", ["-version"]).error) return cannotRun("sqlite3 is not on PATH");
  const up = await startUpstream();
  const lean = await startLean(t, "lean-mcp-fetch-bound");
  try {
    if (lean.error) return broken(lean.error);
    const sent = await postMessages(lean, CHAT, BODY, up.origin);
    if (sent.status !== 200) return broken("the send answered " + sent.status + " " + JSON.stringify(sent.text.slice(0, 160)));
    const db = path.join(lean.storeDir, CHAT + ".sqlite");
    const read = spawnSync("sqlite3", ["-readonly", "-batch", "-noheader", "-separator", "|", db, "select tool_use_id, key from calls"], { encoding: "utf8" });
    const key = Object.fromEntries((read.stdout || "").trim().split("\n").filter(Boolean).map((row) => row.split("|")));
    if (!key.toolu_B1 || !key.toolu_B2) return broken("the store recorded " + JSON.stringify(key) + " " + (read.stderr || "").trim() + ", not the two calls");
    const session = await mcpOpen(lean.origin, CHAT);
    if (!session.init.message?.result) return broken("initialize at /c/" + CHAT + "/mcp answered " + describe(session.init));
    const wrong = [];
    const line = await session.tool("fetch", { key: key.toolu_B1, max_lines: 1 });
    if (line.problem || line.rpcError || !line.result || line.isError) {
      wrong.push("fetch " + key.toolu_B1 + " max_lines 1 answered " + (line.isError ? brief(line) : describe(line)) + ", not a part of the line");
    } else if (line.text.length > ANSWER_MAX_CHARS) {
      wrong.push("fetch " + key.toolu_B1 + " max_lines 1 answered " + line.text.length + " characters of a one-line result of " + LONG_LINE.length + ": the window cannot cut a line");
    } else if (!line.text.includes(LONG_LINE.slice(0, 40))) {
      wrong.push("fetch " + key.toolu_B1 + " max_lines 1 does not begin the line: " + brief(line));
    }
    const whole = await session.tool("fetch", { key: key.toolu_B2 });
    if (whole.problem || whole.rpcError || !whole.result) wrong.push("fetch " + key.toolu_B2 + " answered " + describe(whole));
    else if (whole.text.length > ANSWER_MAX_CHARS) wrong.push("fetch " + key.toolu_B2 + " with no window answered " + whole.text.length + " characters of a 50,000-line result");
    const health = await call(lean.origin, "GET", "/health").catch((error) => ({ status: 0, text: error.message }));
    if (health.status !== 200) wrong.push("after the fetches /health answered " + health.status);
    if (wrong.length) return broken(wrong.join("; "));
    return held("max_lines 1 of a " + LONG_LINE.length + "-character line answered " + line.text.length + " characters beginning the line; " +
      "no window on 50,000 lines answered " + whole.text.length + " characters; both at most " + ANSWER_MAX_CHARS);
  } finally {
    if (!lean.error) await lean.stop();
    await up.close();
  }
});