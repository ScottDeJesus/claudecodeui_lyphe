// The three rules twinned between the TypeScript readers and the engine (rust-transcript-engine, interfaces 2 and 7):
// isResumePlaceholderRow (server/shared/claude-transcript-rows.ts), stripTransparentWrapperPrefix and
// localCommandDisplayText (server/shared/local-commands.ts). Each TypeScript rule's comment names its twin's file,
// rust/transcript-engine/src/search/claude_row.rs; claude_row.rs names each TypeScript file once per twinned rule; the
// turn lookalike rule has one home in claude_row.rs, so claude-transcript-rows.ts holds no isClaudeTurnLookalike;
// and docstore govern names both MAN-8054 and the engine's manual row MAN-10329 (the row or one of its
// parts) for all three files,
// so whoever edits one side is shown the other.
//
// protects: server/shared/claude-transcript-rows.ts, server/shared/local-commands.ts, rust/transcript-engine/src/search/claude_row.rs
// writes: none

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const RUST = "rust/transcript-engine/src/search/claude_row.rs";
const TWINS = [
  ["server/shared/claude-transcript-rows.ts", ["isResumePlaceholderRow"]],
  ["server/shared/local-commands.ts", ["stripTransparentWrapperPrefix", "localCommandDisplayText"]],
];
const SHARED = "MAN-8054";
const ENGINE = "MAN-10329";

/** The engine's manual row and its parts: govern names whichever of them is nearest the file. */
function engineTokens() {
  const out = spawnSync(DOCSTORE, ["get", ENGINE, "--text"], { encoding: "utf8", timeout: 30000 });
  const parts = (/^parts: (.+)$/m.exec(String(out.stdout || "")) || [])[1] || "";
  return [ENGINE, ...parts.split(/,\s*/).map((token) => token.trim()).filter(Boolean)];
}

/** The lines between the previous declaration (or a closing brace) and the rule's export line. */
function commentAbove(source, name) {
  const lines = source.split("\n");
  const at = lines.findIndex((line) => line.startsWith("export function " + name + "("));
  if (at < 0) return null;
  let from = at - 1;
  while (from >= 0 && lines[from].trim() !== "}" && !/^(export |const |import |type )/.test(lines[from])) from -= 1;
  return lines.slice(from + 1, at).join("\n");
}

function governing(relative) {
  const out = spawnSync(DOCSTORE, ["govern", path.join(REPO, relative), "--touch", "write", "--limit", "200", "--text"], { encoding: "utf8", timeout: 60000 });
  if (out.error || out.status !== 0) return { why: "docstore govern " + relative + " exited " + (out.status ?? out.error?.code) };
  return { tokens: new Set(String(out.stdout).split("\n").map((line) => (/^((?:MAN|INV)-\d+)/.exec(line) || [])[1]).filter(Boolean)) };
}

runCase(async () => {
  const wrong = [];
  for (const [file, rules] of TWINS) {
    const source = fs.readFileSync(path.join(REPO, file), "utf8");
    if (source.includes("isClaudeTurnLookalike")) wrong.push(file + " still holds isClaudeTurnLookalike: the turn lookalike rule has one home, claude_row.rs");
    for (const rule of rules) {
      const comment = commentAbove(source, rule);
      if (comment === null) wrong.push(file + " exports no " + rule);
      else if (!comment.includes("claude_row.rs")) wrong.push(rule + "'s comment in " + file + " does not name claude_row.rs");
    }
  }
  const rustPath = path.join(REPO, RUST);
  if (!fs.existsSync(rustPath)) wrong.push(RUST + " is not on disk");
  else {
    const rust = fs.readFileSync(rustPath, "utf8");
    for (const [file, rules] of TWINS) {
      const name = path.basename(file);
      const count = rust.split(name).length - 1;
      if (count < rules.length) wrong.push(RUST + " names " + name + " " + count + " times, not once per twinned rule");
    }
  }
  const seen = [];
  const engine = engineTokens();
  for (const file of [TWINS[0][0], TWINS[1][0], RUST]) {
    const answer = governing(file);
    if (answer.why) { wrong.push(answer.why); continue; }
    const absent = [];
    if (!answer.tokens.has(SHARED)) absent.push(SHARED);
    if (!engine.some((token) => answer.tokens.has(token))) absent.push(ENGINE + " or any of its parts (" + engine.slice(1).join(", ") + ")");
    if (absent.length) wrong.push("docstore govern " + file + " does not name " + absent.join(" and "));
    seen.push(path.basename(file) + ": " + [SHARED, ...engine].filter((token) => answer.tokens.has(token)).join("+"));
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("each of the three TypeScript rules names claude_row.rs, claude_row.rs names both TypeScript files per rule, and govern names " + SHARED + " and " + ENGINE + " or a part of it for all three (" + seen.join(", ") + ")");
});
