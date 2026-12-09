// protects: .verify/probe-error-result.sh, .verify/chat-idle-restore.sh, .verify/probe-cursor-error-result.sh, .verify/probe-first-turn-resume.sh, .verify/kaylee-closing-breakages.py
// writes: none
//
// The .verify probes that build a scratch worktree, read from disk -> every statement that links the repo's node_modules into
// a scratch folder is found -> a script that still makes such a link also gives Vite a cache of its own there
// (CERBERUS_SCRATCH_VITE_CACHE, --cacheDir or cacheDir in code, never only in a comment). A linked node_modules with no cache of
// its own is how a Vite run in a scratch folder rewrote the live node_modules/.vite (card c-2341). A script that is gone, or
// links no node_modules, holds.
import fs from "node:fs";
import path from "node:path";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const SCRIPTS = [
  ".verify/probe-error-result.sh",
  ".verify/chat-idle-restore.sh",
  ".verify/probe-cursor-error-result.sh",
  ".verify/probe-first-turn-resume.sh",
  ".verify/kaylee-closing-breakages.py",
];
const LINK = /(\bln\s+-\w*s\w*\b|symlinkSync|\bsymlink\s*\(|os\.symlink|\.symlink_to\s*\()[^\n]*node_modules|node_modules[^\n]*(\.symlink_to\s*\(|os\.symlink)/;
const OWN_CACHE = /CERBERUS_SCRATCH_VITE_CACHE|--cacheDir|cacheDir/;
const isComment = (line) => /^\s*(#|\/\/)/.test(line);

runCase(async () => {
  const fails = [];
  const saw = [];
  for (const rel of SCRIPTS) {
    let text;
    try { text = fs.readFileSync(path.join(ROOT, rel), "utf8"); } catch { saw.push(rel + ": gone"); continue; }
    const lines = text.split("\n");
    const code = lines.filter((l) => !isComment(l));
    const links = lines.map((l, i) => [l, i + 1]).filter(([l]) => !isComment(l) && LINK.test(l)).map(([, n]) => n);
    if (!links.length) { saw.push(rel + ": links no node_modules"); continue; }
    if (code.some((l) => OWN_CACHE.test(l))) { saw.push(rel + ": links node_modules (line " + links.join(",") + ") with a cache of its own"); continue; }
    fails.push(rel + " links the live node_modules at line " + links.join(",") + " and gives Vite no cache of its own");
  }
  if (fails.length) return broken(fails.join(" | "));
  return held(saw.join("; "));
});
