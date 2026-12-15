// protects: rust/lean-context/src/turns.rs, rust/lean-context/src/proxy.rs, rust/lean-context/src/store.rs, rust/lean-context/src/main.rs
// writes: none
//
// A lean-context release binary on a scratch store, a recording loopback upstream named in X-Lean-Upstream → one
// messages body (two finished turns with long Bash results, then a current turn) is POSTed twice, then the same chat
// one turn later → the two first sends forward one body (one sha256) in which only the most recent finished turn's
// long result became a "[lean k1] …" string and every other byte is the sent body's (the older finished turn, the
// current turn, "temperature":0.70, a 20-digit seed, metadata's key order); the later send carries that short form
// byte for byte again and compacts only the newly finished turn, as k2; the reply streams back as the upstream sent
// it, and each request writes one `lean chat=… swapped=… compacted=1|0|1 bytes=<in>-><out> input_tokens=1234
// cache_read=567 prompt_n=89` line, the last three read from the canned stream (lib/lean_context_rig.mjs).

import { createHash } from "node:crypto";

import { broken, held, runCase } from "../lib/case.mjs";
import {
  calls, leanBody, postMessages, results, says, SSE, startLean, startUpstream, textLines, userBlocks, userSays,
} from "../lib/lean_context_rig.mjs";

const CHAT = "case-swap-1";
const LOG_WAIT_MS = 3000;
const LOG = /^lean chat=(\S+) swapped=(\d+) compacted=(\d+) bytes=(\d+)->(\d+) input_tokens=(\d+) cache_read=(\d+) prompt_n=(\d+)$/;
const sha = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

const B_CONTENT = [{ type: "text", text: textLines("B", 25, 30) + "\nthe last B line" }];
const C_CONTENT = textLines("C", 20, 30) + "\nthe last C line";
const TURN_A = [
  userSays("list the scratch folder"),
  calls(["toolu_A1", "Bash", { command: "ls -la /srv/scratch", description: "List the scratch folder files" }]),
  results(["toolu_A1", textLines("A", 30, 30)]),
  says("Listed."),
];
const TURN_B = [
  userBlocks("print the build log"),
  calls(["toolu_B1", "Bash", { command: "cat build.log", description: "Print the build log file" }], ["toolu_B2", "Read", { file_path: "/srv/a.txt" }]),
  results(["toolu_B1", B_CONTENT], ["toolu_B2", "a short file"]),
  says("Printed."),
];
const TURN_C = [
  userSays("what does line 7 say?"),
  calls(["toolu_C1", "Bash", { command: "cat error.log", description: "Print the error log file" }]),
  results(["toolu_C1", C_CONTENT]),
  says("Line 7 is in the build log."),
];
const SENT_1 = leanBody([...TURN_A, ...TURN_B, TURN_C[0]]);
const SENT_2 = leanBody([...TURN_A, ...TURN_B, ...TURN_C, userSays("and line 3 of the error log?")]);
const PLACE_B1 = ["toolu_B1's result", '"tool_use_id":"toolu_B1","content":', JSON.stringify(B_CONTENT)];
const PLACE_C1 = ["toolu_C1's result", '"tool_use_id":"toolu_C1","content":', JSON.stringify(C_CONTENT)];

const firstDiff = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i += 1; return i; };
const around = (text, at) => JSON.stringify(text.slice(at, at + 60));

function jsonStringAt(text, at) {
  if (text[at] !== '"') return null;
  for (let i = at + 1; i < text.length; i += 1) {
    if (text[i] === "\\") { i += 1; continue; }
    if (text[i] === '"') { try { return { value: JSON.parse(text.slice(at, i + 1)), end: i + 1 }; } catch { return null; } }
  }
  return null;
}

/** The forwarded text read against the sent one, where only the named results' content may change, each to a string. */
function swaps(sent, forwarded, places) {
  let s = 0;
  let f = 0;
  const got = [];
  for (const [label, needle, original] of places) {
    const at = sent.indexOf(needle + original, s);
    const head = sent.slice(s, at + needle.length);
    if (forwarded.slice(f, f + head.length) !== head) {
      const d = firstDiff(head, forwarded.slice(f));
      return { why: "before " + label + " the forwarded body leaves the sent one at its byte " + (f + d) + ": sent " + around(head, d) + ", forwarded " + around(forwarded, f + d) };
    }
    f += head.length;
    const value = jsonStringAt(forwarded, f);
    if (!value) return { why: label + "'s content went up as " + around(forwarded, f) + ", not a short-form string" };
    got.push(value.value);
    f = value.end;
    s = at + needle.length + original.length;
  }
  if (forwarded.slice(f) !== sent.slice(s)) {
    const d = firstDiff(sent.slice(s), forwarded.slice(f));
    return { why: "after the last swapped result the forwarded body leaves the sent one at its byte " + (f + d) + ": sent " + around(sent, s + d) + ", forwarded " + around(forwarded, f + d) };
  }
  return { got };
}

runCase(async (t) => {
  const up = await startUpstream();
  const lean = await startLean(t, "lean-swap");
  try {
    if (lean.error) return broken(lean.error);
    const sent = [SENT_1, SENT_1, SENT_2];
    const replies = [];
    for (const body of sent) replies.push(await postMessages(lean, CHAT, body, up.origin));
    const wrong = [];
    replies.forEach((reply, i) => {
      if (reply.status !== 200 || reply.text !== SSE) {
        wrong.push("request " + (i + 1) + " answered " + reply.status + " " + (reply.text === SSE ? "with the stream" : JSON.stringify(reply.text.slice(0, 120))) + ", not the upstream's 200 stream as sent");
      }
    });
    const ups = up.seen.filter((seen) => seen.method === "POST");
    if (ups.length !== 3) return broken("the upstream received " + ups.length + " POSTs for 3 sends " + JSON.stringify(up.seen.map((seen) => seen.method + " " + seen.url)) + (wrong.length ? "; " + wrong.join("; ") : ""));
    const forwarded = ups.map((seen) => seen.body.toString("utf8"));
    ups.forEach((seen, i) => { if (seen.url !== "/v1/messages?beta=true") wrong.push("request " + (i + 1) + " went up to " + seen.url + ", not /v1/messages?beta=true"); });
    if (sha(forwarded[0]) !== sha(forwarded[1])) {
      wrong.push("one body sent twice went up as two (sha256 " + sha(forwarded[0]) + " and " + sha(forwarded[1]) + ", apart from byte " + firstDiff(forwarded[0], forwarded[1]) + ")");
    }
    const first = swaps(SENT_1, forwarded[0], [PLACE_B1]);
    if (first.why) wrong.push("first send: " + first.why);
    else if (!/^\[lean k1\] ok · 26 lines · /.test(first.got[0])) wrong.push("first send: the last finished turn's result went up as " + JSON.stringify(first.got[0]).slice(0, 160) + ", not \"[lean k1] ok · 26 lines · …\"");
    const later = swaps(SENT_2, forwarded[2], [PLACE_B1, PLACE_C1]);
    if (later.why) wrong.push("one turn later: " + later.why);
    else {
      if (!first.why && later.got[0] !== first.got[0]) wrong.push("one turn later toolu_B1's short form went up as " + JSON.stringify(later.got[0]) + ", not byte for byte " + JSON.stringify(first.got[0]));
      if (!/^\[lean k2\] ok · 21 lines · /.test(later.got[1])) wrong.push("one turn later the newly finished turn's result went up as " + JSON.stringify(later.got[1]).slice(0, 160) + ", not \"[lean k2] ok · 21 lines · …\"");
    }
    const deadline = Date.now() + LOG_WAIT_MS;
    while (lean.logLines().length < 3 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
    const lines = lean.logLines();
    if (lines.length !== 3) wrong.push("stdout holds " + lines.length + " lean lines for 3 messages requests: " + JSON.stringify(lines).slice(0, 300));
    else {
      lines.forEach((line, i) => {
        const m = LOG.exec(line);
        const want = "chat=" + CHAT + " swapped>=" + [0, 1, 1][i] + " compacted=" + [1, 0, 1][i] + " bytes=" + Buffer.byteLength(sent[i]) + "->" + ups[i].body.length + " input_tokens=1234 cache_read=567 prompt_n=89";
        const fits = m && m[1] === CHAT && Number(m[2]) >= [0, 1, 1][i] && Number(m[3]) === [1, 0, 1][i] && Number(m[4]) === Buffer.byteLength(sent[i]) &&
          Number(m[5]) === ups[i].body.length && m[6] === "1234" && m[7] === "567" && m[8] === "89";
        if (!fits) wrong.push("log line " + (i + 1) + " reads " + JSON.stringify(line) + ", wanted " + want);
      });
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("two sends forwarded one body (sha256 " + sha(forwarded[0]) + ") with only toolu_B1's result swapped to " + JSON.stringify(first.got[0]) +
      "; one turn later it came back byte for byte and toolu_C1 became " + JSON.stringify(later.got[1]) + "; the log read " + JSON.stringify(lines[2]));
  } finally {
    if (!lean.error) await lean.stop();
    await up.close();
  }
});
