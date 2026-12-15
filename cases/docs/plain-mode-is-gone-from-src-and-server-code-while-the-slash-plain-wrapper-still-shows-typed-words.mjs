// protects: server/modules/database/migrations.ts, server/shared/local-commands.ts, server/modules/providers/services/session-conversations-engine.ts, rust/transcript-engine/src/search/claude_row.rs, src/shared/userSettings.ts, src/modules/chat/hooks/useChatComposerState.ts, src/modules/chat/ChatInterface.tsx, src/modules/chat/composer/ChatComposer.tsx
// writes: none
//
// Plain mode gone from the app's code, /plain kept for the chats that hold it (lean-context-mode, phase 5: "grep -rn plainMode
// src server printing nothing but the server phase's migration line"; "These stay exactly as they are, because they show a
// /plain message the way he typed it in chats he already has: the house's commands/plain.md, TRANSPARENT_WRAPPER_COMMANDS ...,
// its consumers, its Rust twin"). As ruled after Accept, the repo's exported MANUAL.md and INVARIANTS.md files are the work
// box's rows in print and stay as they stand, their Plain lines included, so this case does not read them. Under src and
// server no other file names plainMode or PlainMode but on the migration's DELETE of Plain's preference rows;
// usePlainModePreference.ts is gone; no src line builds a /plain send; no driver under .verify pins plainMode; and the display
// of an old /plain message stands: TRANSPARENT_WRAPPER_COMMANDS is new Set(['/plain']) beside stripTransparentWrapperPrefix,
// the conversation search hands it to the engine, the engine's strip_transparent_wrapper_prefix stands, and
// ~/.claude/commands/plain.md is on disk. Read from disk, nothing run.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIGRATION = "DELETE FROM user_preferences WHERE preference_key = 'plainMode'";
const SKIP = new Set(["node_modules", ".git", "target", "dist", "cases", "coverage", ".cache"]);
const EXPORTS = new Set(["MANUAL.md", "INVARIANTS.md"]); // the work box's docstore rows in print, ruled to stay as they stand
const TEXT = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|sql|sh|rs|toml|css|html|py)$/;
const PLAIN_CODE = /plainMode|PlainMode/;
const PLAIN_SEND = /["'`]\/plain\b/;

function* files(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(full);
    else if (entry.isFile()) yield full;
  }
}
const linesOf = (file) => {
  try {
    return fs.readFileSync(file, "utf8").split("\n");
  } catch {
    return [];
  }
};
const readRepo = (file) => linesOf(path.join(REPO, file)).join("\n");
const rel = (file) => path.relative(REPO, file);
const counted = (file) => TEXT.test(file) && !EXPORTS.has(path.basename(file));

runCase(async () => {
  const wrong = new Set();
  let migration = 0;
  let read = 0;
  for (const top of ["src", "server"]) {
    for (const file of files(path.join(REPO, top))) {
      if (!counted(file)) continue;
      read += 1;
      linesOf(file).forEach((line, i) => {
        if (PLAIN_CODE.test(line)) {
          if (line.includes(MIGRATION)) migration++;
          else wrong.add(`${rel(file)}:${i + 1} names ${PLAIN_CODE.exec(line)[0]}`);
        }
        if (top === "src" && PLAIN_SEND.test(line)) wrong.add(`${rel(file)}:${i + 1} builds a /plain send`);
      });
    }
  }
  if (read === 0) return cannotRun("no file under src or server could be read at " + REPO);
  if (fs.existsSync(path.join(REPO, "src/shared/hooks/usePlainModePreference.ts"))) wrong.add("src/shared/hooks/usePlainModePreference.ts is still on disk");
  for (const file of files(path.join(REPO, ".verify"))) {
    if (!counted(file)) continue;
    linesOf(file).forEach((line, i) => {
      if (PLAIN_CODE.test(line)) wrong.add(`${rel(file)}:${i + 1} pins plainMode: ${line.trim().slice(0, 90)}`);
    });
  }

  const local = readRepo("server/shared/local-commands.ts");
  if (!/TRANSPARENT_WRAPPER_COMMANDS\s*=\s*new Set\(\s*\[\s*['"]\/plain['"]\s*\]\s*\)/.test(local)) wrong.add("server/shared/local-commands.ts no longer holds TRANSPARENT_WRAPPER_COMMANDS = new Set(['/plain'])");
  if (!/export function stripTransparentWrapperPrefix\b/.test(local)) wrong.add("server/shared/local-commands.ts no longer exports stripTransparentWrapperPrefix");
  if (!/transparentWrappers\s*:\s*\[\s*\.\.\.TRANSPARENT_WRAPPER_COMMANDS\s*\]/.test(readRepo("server/modules/providers/services/session-conversations-engine.ts"))) wrong.add("the conversation search no longer hands the engine TRANSPARENT_WRAPPER_COMMANDS");
  if (!/fn strip_transparent_wrapper_prefix\b/.test(readRepo("rust/transcript-engine/src/search/claude_row.rs"))) wrong.add("the engine's strip_transparent_wrapper_prefix is gone");
  if (!fs.existsSync(path.join(os.homedir(), ".claude/commands/plain.md"))) wrong.add("~/.claude/commands/plain.md is not on disk");

  const said = [...wrong];
  if (said.length > 0) return broken(said.slice(0, 6).join("; ") + (said.length > 6 ? ` (+${said.length - 6})` : ""));
  return held(`${read} files under src and server read, the exported MANUAL and INVARIANTS files aside: only the migration's DELETE names plainMode (${migration} line); no hook file, no /plain send, no .verify pin; TRANSPARENT_WRAPPER_COMMANDS is new Set(['/plain']) with its engine consumer, its Rust twin and ~/.claude/commands/plain.md`);
});