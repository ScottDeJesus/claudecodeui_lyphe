// protects: server/modules/database/migrations.ts, server/shared/local-commands.ts, server/modules/providers/services/session-conversations-engine.ts, server/modules/providers/list/claude/session-host/MANUAL.md, rust/transcript-engine/src/search/claude_row.rs, src/shared/userSettings.ts, src/modules/chat/hooks/useChatComposerState.ts, src/modules/chat/ChatInterface.tsx
// writes: none
//
// Plain mode gone from the app, /plain kept for the chats that hold it (lean-context-mode, phase 5: "grep -rn plainMode src
// server printing nothing but the server phase's migration line"; "These stay exactly as they are, because they show a /plain
// message the way he typed it in chats he already has: the house's commands/plain.md, TRANSPARENT_WRAPPER_COMMANDS ..., its
// consumers, its Rust twin"). Under src and server no line names plainMode or PlainMode but the migration's DELETE of Plain's
// preference rows; usePlainModePreference.ts is gone; no src line builds a /plain send; no MANUAL.md in the repo describes the
// Plain toggle or names its code; no driver under .verify pins plainMode; and the display of an old /plain message stands:
// TRANSPARENT_WRAPPER_COMMANDS is new Set(['/plain']) beside stripTransparentWrapperPrefix, the conversation search hands it to
// the engine, the engine's strip_transparent_wrapper_prefix stands, and ~/.claude/commands/plain.md is on disk.
// Read from disk, nothing run.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIGRATION = "DELETE FROM user_preferences WHERE preference_key = 'plainMode'";
const SKIP = new Set(["node_modules", ".git", "target", "dist", "cases", "coverage", ".cache"]);
const TEXT = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|sql|sh|rs|toml|css|html|py)$/;
const PLAIN_CODE = /plainMode|PlainMode/;
const PLAIN_DOC = /plainMode|PlainMode|\bPlain (toggle|mode)\b|\bPlain chip\b(?!'s place)/;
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

runCase(async () => {
  const wrong = new Set();
  let migration = 0;
  for (const top of ["src", "server"]) {
    for (const file of files(path.join(REPO, top))) {
      if (!TEXT.test(file)) continue;
      linesOf(file).forEach((line, i) => {
        if (PLAIN_CODE.test(line)) {
          if (line.includes(MIGRATION)) migration++;
          else wrong.add(`${rel(file)}:${i + 1} names ${PLAIN_CODE.exec(line)[0]}`);
        }
        if (top === "src" && PLAIN_SEND.test(line)) wrong.add(`${rel(file)}:${i + 1} builds a /plain send`);
      });
    }
  }
  if (fs.existsSync(path.join(REPO, "src/shared/hooks/usePlainModePreference.ts"))) wrong.add("src/shared/hooks/usePlainModePreference.ts is still on disk");
  for (const file of files(REPO)) {
    const name = path.basename(file);
    const driver = rel(file).startsWith(".verify" + path.sep) && TEXT.test(file);
    if (name !== "MANUAL.md" && !driver) continue;
    linesOf(file).forEach((line, i) => {
      if ((name === "MANUAL.md" ? PLAIN_DOC : PLAIN_CODE).test(line)) wrong.add(`${rel(file)}:${i + 1} ${name === "MANUAL.md" ? "describes Plain" : "pins plainMode"}: ${line.trim().slice(0, 90)}`);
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
  return held(`under src and server only the migration's DELETE names plainMode (${migration} line); no hook file, no /plain send, no MANUAL or .verify line for Plain; TRANSPARENT_WRAPPER_COMMANDS is new Set(['/plain']) with its engine consumer, its Rust twin and ~/.claude/commands/plain.md`);
});
