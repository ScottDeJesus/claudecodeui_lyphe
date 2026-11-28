// protects: server/modules/providers/list/claude/claude-sessions.provider.ts, server/modules/providers/list/claude/claude-transcript-activity.ts, rust/transcript-engine/src/subagents.rs, rust/transcript-engine/src/subagents/, rust/transcript-engine/src/search/claude_row.rs, rust/transcript-engine/src/serve.rs, rust/transcript-engine/src/main.rs
// writes: none
//
// The subagent reader has one home, the engine's subagents verb (rust-transcript-readers-rest, SEAM 3): no server or src file spells the
// deleted per-file Node reader readClaudeSubagentTranscript; the provider keeps no INTERRUPTION_MARKER and no interruption text of its own;
// the crate defines is_claude_turn_lookalike once and subagents.rs calls it and holds the marker; serve's VERBS and main.rs's arms name it.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PROVIDER = "server/modules/providers/list/claude/claude-sessions.provider.ts";
const CRATE = "rust/transcript-engine/src";

function rustFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? rustFiles(full) : entry.name.endsWith(".rs") ? [full] : [];
  });
}

runCase(async () => {
  const wrong = [];
  const grep = spawnSync("git", ["grep", "--untracked", "-n", "-E", "readClaudeSubagentTranscript([^s]|$)", "--", "server", "src"], { cwd: REPO, encoding: "utf8" });
  if (grep.status === 0) wrong.push("the old reader is still spelled: " + grep.stdout.trim().split("\n").slice(0, 3).join(" ; ").slice(0, 300));
  else if (grep.status !== 1) return broken("git grep exited " + grep.status + ": " + String(grep.stderr).trim().slice(0, 200));

  const provider = fs.readFileSync(path.join(REPO, PROVIDER), "utf8");
  for (const word of ["INTERRUPTION_MARKER", "Request interrupted by user"]) {
    if (provider.includes(word)) wrong.push(PROVIDER + " still holds " + word);
  }

  const crate = path.join(REPO, CRATE);
  const definers = rustFiles(crate).filter((file) => /fn\s+is_claude_turn_lookalike\b/.test(fs.readFileSync(file, "utf8")));
  if (definers.length !== 1) wrong.push("is_claude_turn_lookalike is defined in " + definers.length + " files (" + definers.map((file) => path.relative(REPO, file)).join(", ") + "), not 1");
  const verbFiles = [path.join(crate, "subagents.rs")].filter((file) => fs.existsSync(file))
    .concat(fs.existsSync(path.join(crate, "subagents")) ? rustFiles(path.join(crate, "subagents")) : []);
  if (verbFiles.length === 0) wrong.push(CRATE + " holds neither subagents.rs nor subagents/");
  else {
    const text = verbFiles.map((file) => fs.readFileSync(file, "utf8")).join("\n");
    if (!/is_claude_turn_lookalike\s*\(/.test(text)) wrong.push("the subagents verb does not call is_claude_turn_lookalike");
    if (!text.includes("[Request interrupted by user")) wrong.push("the subagents verb does not hold the interruption marker");
  }
  const readOr = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
  const verbsLine = (readOr(path.join(crate, "serve.rs")).match(/const VERBS[^\n]*/) || [""])[0];
  if (!verbsLine.includes("\"subagents\"")) wrong.push("serve's VERBS is " + JSON.stringify(verbsLine.slice(0, 120)) + ", without subagents");
  if (!/"subagents"\s*=>/.test(readOr(path.join(crate, "main.rs")))) wrong.push("main.rs has no \"subagents\" arm");

  if (wrong.length) return broken(wrong.join(" | "));
  return held("no server or src file spells readClaudeSubagentTranscript; the provider holds no INTERRUPTION_MARKER; the crate defines is_claude_turn_lookalike once (" +
    path.relative(REPO, definers[0]) + "); the subagents verb calls it and holds the marker; serve's VERBS and main.rs name subagents");
});
