// protects: rust/lean-context/src/mcp.rs, rust/lean-context/src/store.rs, rust/lean-context/src/shortform.rs, rust/lean-context/src/main.rs
// writes: none
//
// A lean-context release binary over a scratch store folder (lib/lean_context_rig.mjs), a finished turn recording an
// ok Bash call with a usable description, an Exit code 2 call whose description is too short, an is_error call and a
// Read call whose result holds a PNG, then a current turn → tools/call fetch at /c/<chat>/mcp (lib/lean_mcp.mjs) →
// each answer is the header "k1 · Bash · <usable description, or ->", then "input:" and the original input as
// indented JSON in its key order, then "result (<ok | exit 2 | error>, <n> lines; lines a-b shown):" and the original
// text in that window (whole, from_line 3 with max_lines 2, from_line 13 alone); the PNG comes back as MCP image
// content; k99 answers the error result "no k99 in this chat's store" and a quoted key an error result; from_line 0
// and max_lines 0 are refused; windows past the end or past any integer width answer without taking the service down.

import { spawnSync } from "node:child_process";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { call, calls, leanBody, postMessages, results, says, startLean, startUpstream, textLines, userSays } from "../lib/lean_context_rig.mjs";
import { brief, describe, mcpOpen } from "../lib/lean_mcp.mjs";

const CHAT = "case-mcp-fetch";
const OK_TEXT = textLines("W", 13, 30) + "\nthe quokkaneedle sits on the last line"; // 14 lines
const EXIT_TEXT = "Exit code 2\n" + textLines("E", 12, 30); // 13 lines
const ERROR_TEXT = textLines("R", 12, 30); // 12 lines, sent is_error
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const OK_INPUT = { command: "cat walrus.log", description: "Print the walrus keeper log", timeout: 120000 };
const EXIT_INPUT = { command: "make walrus", description: "ls" };
const IMAGE_INPUT = { file_path: "/tmp/walrus-pen.png", description: "Read the walrus pen photo" };
const ERROR_INPUT = { command: "false", description: "Run the failing walrus check" };
const BODY = leanBody([
  userSays("show me the walrus things"),
  calls(["toolu_F1", "Bash", OK_INPUT], ["toolu_F2", "Bash", EXIT_INPUT], ["toolu_F3", "Read", IMAGE_INPUT], ["toolu_F4", "Bash", ERROR_INPUT]),
  results(
    ["toolu_F1", OK_TEXT],
    ["toolu_F2", EXIT_TEXT],
    ["toolu_F3", [{ type: "text", text: "the walrus pen" }, { type: "image", source: { type: "base64", media_type: "image/png", data: PNG } }]],
    ["toolu_F4", ERROR_TEXT, true],
  ),
  says("Shown."),
  userSays("which line holds the needle?"),
]);
const linesOf = (text, from, count) => text.split("\n").slice(from - 1, from - 1 + count).join("\n");

/** A fetch answer's text cut into the design's three parts. */
function partsOf(text) {
  const rows = text.split("\n");
  const at = rows.findIndex((row) => row.startsWith("result ("));
  const inputText = at > 1 && rows[1] === "input:" ? rows.slice(2, at).join("\n") : null;
  let input;
  try {
    input = inputText === null ? undefined : JSON.parse(inputText);
  } catch {
    input = undefined;
  }
  const body = at >= 0 ? rows.slice(at + 1).join("\n").replace(/\n+$/, "") : null;
  return { header: rows[0], inputText, input, resultLine: at >= 0 ? rows[at] : null, body };
}

/** What a fetch answer gets wrong against the parts it should hold (a part left undefined is not judged). */
function fetchWrong(label, answer, want) {
  if (answer.rpcError || answer.isError || answer.status !== 200 || !answer.result) return [label + " answered " + (answer.isError ? brief(answer) : describe(answer))];
  const got = partsOf(answer.text);
  const wrong = [];
  if (want.header !== undefined && got.header !== want.header) wrong.push(label + "'s header is " + JSON.stringify(got.header) + ", not " + JSON.stringify(want.header));
  if (want.input !== undefined) {
    if (got.inputText === null) wrong.push(label + " has no input: line under its header");
    else if (JSON.stringify(got.input) !== JSON.stringify(want.input)) wrong.push(label + "'s input reads " + JSON.stringify(got.inputText.slice(0, 160)) + ", not the original input as JSON in its order");
    else if (!got.inputText.includes("\n")) wrong.push(label + "'s input is one line, not indented JSON");
  }
  if (want.resultLine !== undefined && got.resultLine !== want.resultLine) wrong.push(label + "'s result line is " + JSON.stringify(got.resultLine) + ", not " + JSON.stringify(want.resultLine));
  if (want.body !== undefined && got.body !== want.body) wrong.push(label + " shows " + JSON.stringify((got.body ?? "").slice(0, 160)) + ", not " + JSON.stringify(want.body.slice(0, 160)));
  return wrong;
}

runCase(async (t) => {
  if (spawnSync("sqlite3", ["-version"]).error) return cannotRun("sqlite3 is not on PATH");
  const up = await startUpstream();
  const lean = await startLean(t, "lean-mcp-fetch");
  try {
    if (lean.error) return broken(lean.error);
    const sent = await postMessages(lean, CHAT, BODY, up.origin);
    if (sent.status !== 200) return broken("the send answered " + sent.status + " " + JSON.stringify(sent.text.slice(0, 160)));
    const db = path.join(lean.storeDir, CHAT + ".sqlite");
    const read = spawnSync("sqlite3", ["-readonly", "-batch", "-noheader", "-separator", "|", db, "select tool_use_id, key from calls"], { encoding: "utf8" });
    const key = Object.fromEntries((read.stdout || "").trim().split("\n").filter(Boolean).map((row) => row.split("|")));
    if (!key.toolu_F1 || !key.toolu_F2 || !key.toolu_F3 || !key.toolu_F4) return broken("the store recorded " + JSON.stringify(key) + " " + (read.stderr || "").trim() + ", not the four calls");
    const session = await mcpOpen(lean.origin, CHAT);
    if (!session.init.message?.result) return broken("initialize at /c/" + CHAT + "/mcp answered " + describe(session.init));
    const fetch = (args) => session.tool("fetch", args);
    const wrong = [];
    const k1 = key.toolu_F1;
    wrong.push(...fetchWrong("fetch " + k1, await fetch({ key: k1 }), {
      header: k1 + " · Bash · " + OK_INPUT.description, input: OK_INPUT, resultLine: "result (ok, 14 lines; lines 1-14 shown):", body: OK_TEXT,
    }));
    wrong.push(...fetchWrong("fetch " + k1 + " from_line 3 max_lines 2", await fetch({ key: k1, from_line: 3, max_lines: 2 }), {
      resultLine: "result (ok, 14 lines; lines 3-4 shown):", body: linesOf(OK_TEXT, 3, 2),
    }));
    wrong.push(...fetchWrong("fetch " + k1 + " from_line 13", await fetch({ key: k1, from_line: 13 }), {
      resultLine: "result (ok, 14 lines; lines 13-14 shown):", body: linesOf(OK_TEXT, 13, 2),
    }));
    wrong.push(...fetchWrong("fetch " + key.toolu_F2, await fetch({ key: key.toolu_F2 }), {
      header: key.toolu_F2 + " · Bash · -", input: EXIT_INPUT, resultLine: "result (exit 2, 13 lines; lines 1-13 shown):", body: EXIT_TEXT,
    }));
    wrong.push(...fetchWrong("fetch " + key.toolu_F4, await fetch({ key: key.toolu_F4 }), {
      header: key.toolu_F4 + " · Bash · " + ERROR_INPUT.description, resultLine: "result (error, 12 lines; lines 1-12 shown):", body: ERROR_TEXT,
    }));
    const image = await fetch({ key: key.toolu_F3 });
    wrong.push(...fetchWrong("fetch " + key.toolu_F3, image, { header: key.toolu_F3 + " · Read · " + IMAGE_INPUT.description, input: IMAGE_INPUT }));
    if (image.result && !image.images.some((part) => part.data === PNG && part.mimeType === "image/png")) {
      wrong.push("fetch " + key.toolu_F3 + " carries no image content of the PNG (content types: " + JSON.stringify(image.result.content?.map((part) => part.type) ?? null) + ")");
    }
    const unknown = await fetch({ key: "k99" });
    if (!unknown.isError || !unknown.text.includes("no k99 in this chat's store")) wrong.push("fetch k99 answered " + brief(unknown) + ", not the error result no k99 in this chat's store");
    const quoted = await fetch({ key: "k1' OR '1'='1" });
    if (!quoted.isError || quoted.text.includes("quokkaneedle")) wrong.push("fetch of a quoted key answered " + brief(quoted) + ", not an error result");
    for (const args of [{ key: k1, from_line: 0 }, { key: k1, max_lines: 0 }]) {
      const answer = await fetch(args);
      const refused = answer.rpcError || answer.isError || (answer.status >= 400 && answer.status < 500);
      if (!refused) wrong.push("fetch " + JSON.stringify(args) + " answered " + brief(answer) + ", not a refusal (the window is integers >= 1)");
    }
    const far = [{ key: k1, from_line: 999 }, { key: k1, from_line: 4294967295, max_lines: 4294967295 }, { key: k1, from_line: 9007199254740991, max_lines: 9007199254740991 }];
    for (const args of far) {
      const answer = await fetch(args);
      if (answer.problem) wrong.push("fetch " + JSON.stringify(args) + " got no answer: " + describe(answer));
      else if (answer.result && !answer.isError && /W line \d+:/.test(answer.text)) wrong.push("fetch " + JSON.stringify(args) + " showed lines past the end: " + brief(answer));
    }
    const health = await call(lean.origin, "GET", "/health").catch((error) => ({ status: 0, text: error.message }));
    if (health.status !== 200) wrong.push("after the fetches /health answered " + health.status + ": the service is down (" + (lean.stderr().trim().split("\n").pop() || "no stderr") + ")");
    if (/panicked/.test(lean.stderr())) wrong.push("the service panicked: " + lean.stderr().split("\n").find((line) => line.includes("panicked")));
    if (wrong.length) return broken(wrong.join("; "));
    return held("fetch answered header, input as indented JSON and the windowed original for ok, exit 2 and error; the PNG as image content; " +
      "no k99 in this chat's store; a 0 window refused; windows past the end and past u32 answered with the service still up");
  } finally {
    if (!lean.error) await lean.stop();
    await up.close();
  }
});