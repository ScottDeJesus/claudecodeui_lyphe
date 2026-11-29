// protects: server/modules/transcript-engine/, rust/transcript-engine/, server/modules/providers/list/claude/claude-sessions.provider.ts, server/modules/universe/universe-transcript-tail.ts, server/modules/universe/universe-transcript.tap.ts, server/shared/claude-transcript-rows.ts
// writes: none
//
// The docstore rows that say who reads a Claude transcript (rust-transcript-readers-rest, its closing docs): MAN-10329 with every part
// its parts line names, MAN-10330, MAN-10331, MAN-8054, MAN-708 and MAN-442 name none of the readers the plan deleted
// (isClaudeTurnLookalike, readTranscriptRows, the per-file readClaudeSubagentTranscript, INTERRUPTION_MARKER, learnEngineVersion), and
// no line of them twins is_claude_turn_lookalike with claude-transcript-rows.ts: the rule has one home, the engine.

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const ROWS = ["MAN-10329", "MAN-10330", "MAN-10331", "MAN-8054", "MAN-708", "MAN-442"];
const GONE = /isClaudeTurnLookalike|readTranscriptRows|readClaudeSubagentTranscript(?!s)|INTERRUPTION_MARKER|learnEngineVersion/g;

function get(token) {
  const out = spawnSync(DOCSTORE, ["get", token, "--text"], { encoding: "utf8", timeout: 30000 });
  if (out.error || out.status !== 0) return { why: "docstore get " + token + " exited " + (out.status ?? out.error?.code) + ": " + String(out.stderr || "").trim().slice(0, 150) };
  return { text: String(out.stdout) };
}

runCase(async () => {
  const wrong = [];
  const tokens = [...ROWS];
  const first = get(ROWS[0]);
  const parts = first.text ? ((/^parts: (.+)$/m.exec(first.text) || [])[1] || "") : "";
  for (const token of parts.split(/,\s*/).map((t) => t.trim()).filter(Boolean)) if (!tokens.includes(token)) tokens.push(token);
  for (const token of tokens) {
    const row = token === ROWS[0] ? first : get(token);
    if (row.why) { wrong.push(row.why); continue; }
    const hits = [...new Set(row.text.match(GONE) || [])];
    if (hits.length) wrong.push(token + " still names " + hits.join(", "));
    if (row.text.split("\n").some((line) => line.includes("is_claude_turn_lookalike") && line.includes("claude-transcript-rows.ts"))) {
      wrong.push(token + " still twins is_claude_turn_lookalike with claude-transcript-rows.ts");
    }
  }
  if (wrong.length) return broken(wrong.join(" | "));
  return held(tokens.join(", ") + " name no deleted reader and give is_claude_turn_lookalike no TypeScript twin");
});
