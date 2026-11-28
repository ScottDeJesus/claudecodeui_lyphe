// protects: server/shared/claude-transcript-rows.ts, rust/transcript-engine/src/search/claude_row.rs, server/modules/transcript-engine/, server/modules/providers/list/claude/claude-sessions.provider.ts, server/modules/universe/universe-transcript.tap.ts, server/modules/providers/MANUAL.md, docs/architecture/MANUAL.md
// writes: none
//
// The turn-lookalike rule has one home, the engine (rust-transcript-readers-rest, phase 5): no server, src or docs file spells
// isClaudeTurnLookalike or a reader the plan deleted (readTranscriptRows, readClaudeSubagentTranscript(, INTERRUPTION_MARKER,
// learnEngineVersion); no server or src file defines a lookalike function of its own; the crate defines is_claude_turn_lookalike
// once and its comment names no TypeScript twin; claude-transcript-rows.ts, while it stands, lists neither the transcript tap nor
// the subagent reader among its readers, and once it is gone nothing imports it.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SHARED = "server/shared/claude-transcript-rows.ts";
const CRATE = "rust/transcript-engine/src";
const GONE = "isClaudeTurnLookalike|readTranscriptRows|readClaudeSubagentTranscript\\(|INTERRUPTION_MARKER|learnEngineVersion";
const OWN_LOOKALIKE = "function\\s+\\w*[Ll]ookalike|\\w*[Ll]ookalike\\w*\\s*=\\s*(async\\s*)?\\(";
const OLD_READERS = ["transcript tap", "subagent reader"];

function gitGrep(pattern, dirs) {
  const out = spawnSync("git", ["grep", "--untracked", "-n", "-E", pattern, "--", ...dirs], { cwd: REPO, encoding: "utf8" });
  if (out.status === 1) return { lines: [] };
  if (out.status === 0) return { lines: out.stdout.trim().split("\n") };
  return { why: "git grep exited " + out.status + ": " + String(out.stderr).trim().slice(0, 200) };
}

function rustFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? rustFiles(full) : entry.name.endsWith(".rs") ? [full] : [];
  });
}

/** The doc-comment and attribute lines directly above line at. */
function docAbove(lines, at) {
  let from = at - 1;
  while (from >= 0 && /^\s*(\/\/\/|#\[)/.test(lines[from])) from -= 1;
  return lines.slice(from + 1, at).join("\n");
}

runCase(async () => {
  const wrong = [];
  const gone = gitGrep(GONE, ["server", "src", "docs"]);
  if (gone.why) return broken(gone.why);
  if (gone.lines.length) wrong.push(gone.lines.length + " line(s) still spell a deleted name: " + gone.lines.slice(0, 3).join(" ; ").slice(0, 300));

  const own = gitGrep(OWN_LOOKALIKE, ["server", "src"]);
  if (own.why) return broken(own.why);
  if (own.lines.length) wrong.push("a TypeScript lookalike rule is still defined: " + own.lines.slice(0, 2).join(" ; ").slice(0, 200));

  const definers = [];
  for (const file of rustFiles(path.join(REPO, CRATE))) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, at) => {
      if (/^\s*pub(\([^)]*\))?\s+fn\s+is_claude_turn_lookalike\b/.test(line)) definers.push({ file: path.relative(REPO, file), doc: docAbove(lines, at) });
    });
  }
  if (definers.length !== 1) wrong.push("the crate defines is_claude_turn_lookalike " + definers.length + " times");
  else if (/Twin of|isClaudeTurnLookalike|claude-transcript-rows/.test(definers[0].doc)) {
    wrong.push("the comment on is_claude_turn_lookalike in " + definers[0].file + " still names a TypeScript twin: " + definers[0].doc.replace(/\s+/g, " ").slice(0, 160));
  }

  const shared = path.join(REPO, SHARED);
  let sharedSays;
  if (fs.existsSync(shared)) {
    const text = fs.readFileSync(shared, "utf8");
    const listed = OLD_READERS.filter((words) => text.includes(words));
    if (listed.length) wrong.push(SHARED + " still lists " + listed.join(" and ") + " among its readers");
    sharedSays = SHARED + " stands without them";
  } else {
    const users = gitGrep("claude-transcript-rows", ["server", "src"]);
    if (users.why) return broken(users.why);
    if (users.lines.length) wrong.push(SHARED + " is deleted but still imported: " + users.lines.slice(0, 2).join(" ; ").slice(0, 200));
    sharedSays = SHARED + " is deleted and imported by nothing";
  }

  if (wrong.length) return broken(wrong.join(" | "));
  return held("server, src and docs spell none of the deleted names; no TypeScript lookalike rule; is_claude_turn_lookalike is defined once (" + definers[0].file + ") naming no twin; " + sharedSays);
});
