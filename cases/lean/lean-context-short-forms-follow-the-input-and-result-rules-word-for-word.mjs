// protects: rust/lean-context/src/shortform.rs, rust/lean-context/src/turns.rs, rust/lean-context/src/store.rs
// writes: none
//
// A lean-context release binary on a scratch store (lib/lean_context_rig.mjs) → one finished turn of eight calls is
// sent, then a current turn → each call goes up as the design's short-form rules say, word for word:
//   Bash, a 260-char command, a usable description, is_error with "Exit code 2" → input [lean kN · 260 chars] with no
//     line after it; result [lean kN] exit 2 · 14 lines · 399 chars · first: "Exit code 2", is_error kept;
//   Write, 1,234-char content, no description → [lean kN · 1,234 chars] <its first non-empty line, cut to 80>; its
//     short result passes as sent;
//   mcp__probe__run_query, description "run query" (too short), long strings nested in an object and an array → each
//     gets the call's one key and its own first line;
//   mcp__house__run_the_deploy_check, description "Run the deploy check" (only the tool's name) → the line follows;
//   Task, intent "Survey the hooks folder layout" (usable) → no line; its 9-line result → ok · last: cut to 100;
//   a 36-char result holding one image → [lean kN] ok · 2 lines · 36 chars · last: "…", with · 1 image(s) (or
//     · 1 image) after the counts or at the end, the design placing it nowhere;
//   Grep, is_error, "Error: permission denied" → error · … · first: "Error: permission denied", is_error kept;
//   Read with a short input and result → goes up as sent, with no key.

import { broken, held, runCase } from "../lib/case.mjs";
import { calls, leanBody, postMessages, results, says, startLean, startUpstream, textLines, userSays } from "../lib/lean_context_rig.mjs";

const CHAT = "case-forms-1";
const fmt = (n) => n.toLocaleString("en-US");
const firstFilled = (s) => s.split("\n").find((line) => line.trim() !== "");

const CMD = ("echo " + "alpha-beta-gamma ".repeat(20)).slice(0, 260);
const NOTE_HEAD = "# Release notes for the lean context service, written long enough to be cut at eighty characters";
const NOTE = ("\n\n" + NOTE_HEAD + "\n" + "body text of the notes. ".repeat(60)).slice(0, 1234);
const QUERY = ("SELECT key, tool FROM calls WHERE tool = 'Bash' AND created_at > '2026-12-01' " + "OR key LIKE 'k%' ".repeat(12)).slice(0, 230);
const NOTES = "\nfirst real line of the nested notes, kept long so the reference carries it cut\n" + "n".repeat(160);
const TAG = "tag line that sits inside an array and runs on past two hundred characters " + "t".repeat(140);
const SCRIPT = "#!/bin/bash\nset -e\n" + "check_one_thing\n".repeat(14);
const PROMPT = "Look through every folder under hooks and say how it is laid out. ".repeat(5).slice(0, 300);
const EXIT_TEXT = "Exit code 2\n" + textLines("E", 12, 30) + "\nboom at the end";
const TASK_TEXT = textLines("T", 8, 30) + "\n" + "Z".repeat(150);
const SHOT_TEXT = "Screenshot taken\nsaved to /tmp/s.png";
const GREP_TEXT = "Error: permission denied\n" + textLines("G", 9, 30);
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const CALLS = [
  ["toolu_1", "Bash", { command: CMD, description: "Run the long echo pipeline" }, EXIT_TEXT, true],
  ["toolu_2", "Write", { file_path: "/srv/notes.md", content: NOTE }, "File created successfully at: /srv/notes.md", false],
  ["toolu_3", "mcp__probe__run_query", { query: QUERY, description: "run query", options: { notes: NOTES, limit: 5 }, tags: ["short", TAG] }, "3 rows", false],
  ["toolu_4", "mcp__house__run_the_deploy_check", { description: "Run the deploy check", script: SCRIPT }, "passed", false],
  ["toolu_5", "Task", { intent: "Survey the hooks folder layout", prompt: PROMPT }, TASK_TEXT, false],
  ["toolu_6", "mcp__browser__shot", { url: "http://127.0.0.1:5183/" }, [{ type: "text", text: SHOT_TEXT }, { type: "image", source: { type: "base64", media_type: "image/png", data: PNG } }], false],
  ["toolu_7", "Grep", { pattern: "secret" }, GREP_TEXT, true],
  ["toolu_8", "Read", { file_path: "/srv/a.txt" }, "a short file", false],
];

const ref = (k, s, line) => "[lean " + k + " · " + fmt(s.length) + " chars]" + (line ? " " + firstFilled(s).slice(0, 80) : "");
const lastLine = (text) => text.split("\n").filter((line) => line.trim() !== "").at(-1).slice(0, 100);
const summary = (k, status, text, tail) => "[lean " + k + "] " + status + " · " + text.split("\n").length + " lines · " + fmt(text.length) + " chars · " + tail;

/** What each call must go up as, given the key the service gave it: [input, result content, is_error] — or alternatives for the result. */
function wanted(k) {
  return {
    toolu_1: [{ command: ref(k, CMD, false), description: "Run the long echo pipeline" }, [summary(k, "exit 2", EXIT_TEXT, 'first: "Exit code 2"')], true],
    toolu_2: [{ file_path: "/srv/notes.md", content: ref(k, NOTE, true) }, ["File created successfully at: /srv/notes.md"], false],
    toolu_3: [{ query: ref(k, QUERY, true), description: "run query", options: { notes: ref(k, NOTES, true), limit: 5 }, tags: ["short", ref(k, TAG, true)] }, ["3 rows"], false],
    toolu_4: [{ description: "Run the deploy check", script: ref(k, SCRIPT, true) }, ["passed"], false],
    toolu_5: [{ intent: "Survey the hooks folder layout", prompt: ref(k, PROMPT, false) }, [summary(k, "ok", TASK_TEXT, 'last: "' + lastLine(TASK_TEXT) + '"')], false],
    toolu_6: [{ url: "http://127.0.0.1:5183/" }, ["1 image(s)", "1 image"].flatMap((count) => [
      summary(k, "ok", SHOT_TEXT, 'last: "saved to /tmp/s.png" · ' + count),
      summary(k, "ok", SHOT_TEXT, count + ' · last: "saved to /tmp/s.png"'),
    ]), false],
    toolu_7: [{ pattern: "secret" }, [summary(k, "error", GREP_TEXT, 'first: "Error: permission denied"')], true],
    toolu_8: [{ file_path: "/srv/a.txt" }, ["a short file"], false],
  };
}

const SENT = leanBody([
  userSays("run every check"),
  calls(...CALLS.map(([id, name, input]) => [id, name, input])),
  results(...CALLS.map(([id, , , content, isError]) => [id, content, isError])),
  says("All ran."),
  userSays("what failed?"),
]);

runCase(async (t) => {
  const up = await startUpstream();
  const lean = await startLean(t, "lean-forms");
  try {
    if (lean.error) return broken(lean.error);
    const reply = await postMessages(lean, CHAT, SENT, up.origin);
    const went = up.seen.find((seen) => seen.method === "POST");
    if (reply.status !== 200 || !went) return broken("the send answered " + reply.status + " " + JSON.stringify(reply.text.slice(0, 160)) + " and " + (went ? "reached" : "never reached") + " the upstream");
    const messages = JSON.parse(went.body.toString("utf8")).messages;
    const uses = new Map(messages[1].content.map((block) => [block.id, block]));
    const outs = new Map(messages[2].content.map((block) => [block.tool_use_id, block]));
    const keyOf = (id) => /\[lean (k\d+)/.exec(JSON.stringify(uses.get(id)?.input) + JSON.stringify(outs.get(id)?.content))?.[1];
    const wrong = [];
    const keys = [];
    for (const [id, name] of CALLS) {
      const k = keyOf(id);
      if (id === "toolu_8") { if (k) wrong.push("the short Read call got key " + k); }
      else if (!k) wrong.push(id + " (" + name + ") went up with no [lean k…] form");
      else keys.push(k);
      const [input, contents, isError] = wanted(k || "k?")[id];
      const gotInput = JSON.stringify(uses.get(id)?.input);
      if (gotInput !== JSON.stringify(input)) wrong.push(id + " (" + name + ") input went up as " + gotInput.slice(0, 260) + ", wanted " + JSON.stringify(input).slice(0, 260));
      const out = outs.get(id);
      const gotContent = out?.content;
      const sameAsSent = JSON.stringify(gotContent) === JSON.stringify(CALLS.find((row) => row[0] === id)[3]);
      const fits = contents.some((want) => want === gotContent) || (contents[0] === CALLS.find((row) => row[0] === id)[3] && sameAsSent);
      if (!fits) wrong.push(id + " (" + name + ") result went up as " + JSON.stringify(gotContent).slice(0, 200) + ", wanted " + JSON.stringify(contents[0]).slice(0, 200));
      if (Boolean(out?.is_error) !== isError) wrong.push(id + " (" + name + ") is_error went up " + out?.is_error + ", sent " + isError);
    }
    if (new Set(keys).size !== keys.length) wrong.push("two calls share a key: " + keys.join(", "));
    if (wrong.length) return broken(wrong.join("; "));
    return held("seven long calls went up as the rules write them, keys " + keys.join(", ") + ", e.g. " + JSON.stringify(outs.get("toolu_1").content) + " and " +
      JSON.stringify(uses.get("toolu_2").input.content) + "; the short Read passed with no key");
  } finally {
    if (!lean.error) await lean.stop();
    await up.close();
  }
});
